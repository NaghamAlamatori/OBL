import crypto from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import type { StaffOffDay } from "@/types/database";

const offDaySchema = z
  .object({
    staff_id: z.string().uuid("يرجى اختيار الموظف."),
    start_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "صيغة تاريخ البداية غير صالحة."),
    end_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "صيغة تاريخ النهاية غير صالحة."),
    notes: z.string().trim().optional().nullable(),
  })
  .refine((data) => data.end_date >= data.start_date, {
    message: "تاريخ النهاية يجب أن يكون مساوياً لتاريخ البداية أو بعده.",
    path: ["end_date"],
  });

export type OffDayInput = z.input<typeof offDaySchema>;

export interface ConflictingAppointmentPreview {
  id: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  client_name: string;
}

export class OffDayConflictError extends Error {
  conflicts: ConflictingAppointmentPreview[];
  constructor(conflicts: ConflictingAppointmentPreview[]) {
    super(
      `لا يمكن حفظ الإجازة لوجود ${conflicts.length} موعد/مواعيد مجدولة للموظف خلال هذه الفترة. يرجى تعديل أو إلغاء المواعيد أولاً.`
    );
    this.name = "OffDayConflictError";
    this.conflicts = conflicts;
  }
}

interface RawOffDayRow extends Record<string, unknown> {
  id: string;
  staff_id: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  staff_full_name?: string;
  staff_calendar_color?: string;
  staff_is_active?: number;
}

function mapOffDayRow(row: RawOffDayRow): StaffOffDay {
  return {
    id: row.id,
    staff_id: row.staff_id,
    start_date: row.start_date,
    end_date: row.end_date,
    notes: row.notes ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    staff: row.staff_full_name
      ? {
          id: row.staff_id,
          full_name: row.staff_full_name,
          calendar_color: row.staff_calendar_color ?? "#D8CFC3",
          is_active: Boolean(row.staff_is_active ?? 1),
        }
      : null,
  };
}

export async function listOffDays(options?: {
  staffId?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<StaffOffDay[]> {
  const db = await getDb();
  const conditions: string[] = [];
  const params: string[] = [];

  if (options?.staffId) {
    conditions.push("o.staff_id = ?");
    params.push(options.staffId);
  }
  if (options?.fromDate && options?.toDate) {
    conditions.push("o.end_date >= ? AND o.start_date <= ?");
    params.push(options.fromDate, options.toDate);
  } else if (options?.fromDate) {
    conditions.push("o.end_date >= ?");
    params.push(options.fromDate);
  } else if (options?.toDate) {
    conditions.push("o.start_date <= ?");
    params.push(options.toDate);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = await db.all<RawOffDayRow>(
    `SELECT
      o.*,
      s.full_name AS staff_full_name,
      s.calendar_color AS staff_calendar_color,
      s.is_active AS staff_is_active
    FROM staff_off_days o
    JOIN staff s ON s.id = o.staff_id
    ${whereClause}
    ORDER BY o.start_date DESC, s.full_name ASC`,
    params
  );

  return rows.map(mapOffDayRow);
}

export async function getOffDayById(id: string): Promise<StaffOffDay | null> {
  const db = await getDb();
  const row = await db.get<RawOffDayRow>(
    `SELECT
      o.*,
      s.full_name AS staff_full_name,
      s.calendar_color AS staff_calendar_color,
      s.is_active AS staff_is_active
    FROM staff_off_days o
    JOIN staff s ON s.id = o.staff_id
    WHERE o.id = ?`,
    [id]
  );
  return row ? mapOffDayRow(row) : null;
}

export async function findConflictingAppointmentsForOffDay(
  staffId: string,
  startDate: string,
  endDate: string
): Promise<ConflictingAppointmentPreview[]> {
  const db = await getDb();
  return db.all<{
    id: string;
    appointment_date: string;
    start_time: string;
    end_time: string;
    client_name: string;
  }>(
    `SELECT
      a.id,
      a.appointment_date,
      a.start_time,
      a.end_time,
      c.full_name AS client_name
    FROM appointments a
    JOIN clients c ON c.id = a.client_id
    WHERE a.staff_id = ?
      AND a.status = 'scheduled'
      AND a.appointment_date BETWEEN ? AND ?
    ORDER BY a.appointment_date ASC, a.start_time ASC`,
    [staffId, startDate, endDate]
  );
}

export async function createOffDay(input: OffDayInput): Promise<StaffOffDay> {
  const parsed = offDaySchema.parse(input);
  const conflicts = await findConflictingAppointmentsForOffDay(
    parsed.staff_id,
    parsed.start_date,
    parsed.end_date
  );
  if (conflicts.length > 0) {
    throw new OffDayConflictError(conflicts);
  }

  const db = await getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO staff_off_days (
      id, staff_id, start_date, end_date, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      parsed.staff_id,
      parsed.start_date,
      parsed.end_date,
      parsed.notes || null,
      now,
      now,
    ]
  );

  notifySalonChange("off_days");
  return (await getOffDayById(id))!;
}

export async function updateOffDay(
  id: string,
  input: Partial<OffDayInput>
): Promise<StaffOffDay> {
  const existing = await getOffDayById(id);
  if (!existing) {
    throw new Error("سجل يوم العطلة غير موجود.");
  }

  const parsed = offDaySchema.parse({
    staff_id: input.staff_id ?? existing.staff_id,
    start_date: input.start_date ?? existing.start_date,
    end_date: input.end_date ?? existing.end_date,
    notes: input.notes !== undefined ? input.notes : existing.notes,
  });

  const conflicts = await findConflictingAppointmentsForOffDay(
    parsed.staff_id,
    parsed.start_date,
    parsed.end_date
  );
  if (conflicts.length > 0) {
    throw new OffDayConflictError(conflicts);
  }

  const db = await getDb();
  const now = new Date().toISOString();

  await db.run(
    `UPDATE staff_off_days SET
      staff_id = ?,
      start_date = ?,
      end_date = ?,
      notes = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      parsed.staff_id,
      parsed.start_date,
      parsed.end_date,
      parsed.notes || null,
      now,
      id,
    ]
  );

  notifySalonChange("off_days");
  return (await getOffDayById(id))!;
}

export async function deleteOffDay(id: string): Promise<void> {
  const db = await getDb();
  const result = await db.run("DELETE FROM staff_off_days WHERE id = ?", [id]);
  if (result.changes === 0) {
    throw new Error("سجل يوم العطلة غير موجود.");
  }
  notifySalonChange("off_days");
}
