import crypto from "node:crypto";
import { z } from "zod";
import { getDb, withTransaction } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import type { StaffBreak, StaffScheduleDay } from "@/types/database";

const timeSchema = z.preprocess(
  (val) => (typeof val === "string" ? val.trim().slice(0, 5) : val),
  z.string().regex(/^\d{2}:\d{2}$/, "صيغة الوقت غير صالحة (HH:MM).")
);

const optionalTimeSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return null;
    if (typeof val === "string") {
      const trimmed = val.trim();
      return trimmed ? trimmed.slice(0, 5) : null;
    }
    return val;
  },
  z
    .string()
    .regex(/^\d{2}:\d{2}$/, "صيغة وقت الاستراحة غير صالحة (HH:MM).")
    .nullable()
);

const scheduleDayInputSchema = z
  .object({
    day_of_week: z.coerce.number().int().min(0).max(6),
    is_working: z.boolean(),
    start_time: timeSchema,
    end_time: timeSchema,
    break_start_time: optionalTimeSchema.optional().default(null),
    break_end_time: optionalTimeSchema.optional().default(null),
  })
  .superRefine((d, ctx) => {
    if (d.end_time <= d.start_time) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "وقت نهاية الدوام يجب أن يكون بعد وقت البداية.",
        path: ["end_time"],
      });
    }

    const hasBreakStart = Boolean(d.break_start_time);
    const hasBreakEnd = Boolean(d.break_end_time);
    if (hasBreakStart !== hasBreakEnd) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "يجب تحديد وقت بداية ونهاية الاستراحة معاً.",
        path: ["break_end_time"],
      });
      return;
    }

    if (d.break_start_time && d.break_end_time) {
      if (d.break_end_time <= d.break_start_time) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "وقت نهاية الاستراحة يجب أن يكون بعد وقت البداية.",
          path: ["break_end_time"],
        });
      }
      if (
        d.is_working &&
        (d.break_start_time < d.start_time || d.break_end_time > d.end_time)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "وقت الاستراحة يجب أن يكون ضمن ساعات عمل اليوم.",
          path: ["break_start_time"],
        });
      }
    }
  });

const staffScheduleSchema = z
  .array(scheduleDayInputSchema)
  .min(1, "يرجى إرسال جدول يوم واحد على الأقل.")
  .max(7)
  .refine(
    (days) =>
      new Set(days.map((d) => d.day_of_week)).size === days.length,
    "لا يمكن تكرار نفس اليوم في جدول العمل."
  );

const staffBreakSchema = z
  .object({
    staff_id: z.string().uuid("يرجى اختيار الموظف."),
    break_date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "تاريخ الاستراحة غير صالح."),
    start_time: timeSchema,
    end_time: timeSchema,
    notes: z.string().trim().optional().nullable(),
  })
  .refine((b) => b.end_time > b.start_time, {
    message: "وقت نهاية الاستراحة يجب أن يكون بعد وقت البداية.",
    path: ["end_time"],
  });

export type StaffScheduleDayInput = z.input<typeof scheduleDayInputSchema>;
export type StaffBreakInput = z.input<typeof staffBreakSchema>;

interface RawScheduleRow extends Record<string, unknown> {
  id: string;
  staff_id: string;
  day_of_week: number;
  is_working: number;
  start_time: string;
  end_time: string;
  break_start_time: string | null;
  break_end_time: string | null;
  created_at: string;
  updated_at: string;
}

interface RawBreakRow extends Record<string, unknown> {
  id: string;
  staff_id: string;
  break_date: string;
  start_time: string;
  end_time: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  staff_full_name?: string;
  staff_calendar_color?: string;
  staff_is_active?: number;
}

function mapScheduleRow(row: RawScheduleRow): StaffScheduleDay {
  return {
    id: row.id,
    staff_id: row.staff_id,
    day_of_week: Number(row.day_of_week),
    is_working: Boolean(row.is_working),
    start_time: row.start_time,
    end_time: row.end_time,
    break_start_time: row.break_start_time ?? null,
    break_end_time: row.break_end_time ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function mapBreakRow(row: RawBreakRow): StaffBreak {
  return {
    id: row.id,
    staff_id: row.staff_id,
    break_date: row.break_date,
    start_time: row.start_time,
    end_time: row.end_time,
    notes: row.notes ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    staff: row.staff_full_name
      ? {
          id: row.staff_id,
          full_name: row.staff_full_name,
          calendar_color: row.staff_calendar_color ?? "#8FA8BD",
          is_active: Boolean(row.staff_is_active),
        }
      : null,
  };
}

export function getDayOfWeekFromIsoDate(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export async function listStaffSchedules(
  staffId?: string
): Promise<StaffScheduleDay[]> {
  const db = await getDb();
  const rows = staffId
    ? await db.all<RawScheduleRow>(
        "SELECT * FROM staff_schedules WHERE staff_id = ? ORDER BY day_of_week ASC",
        [staffId]
      )
    : await db.all<RawScheduleRow>(
        "SELECT * FROM staff_schedules ORDER BY staff_id ASC, day_of_week ASC"
      );
  return rows.map(mapScheduleRow);
}

export async function saveStaffSchedule(
  staffId: string,
  daysInput: StaffScheduleDayInput[]
): Promise<StaffScheduleDay[]> {
  const parsedDays = staffScheduleSchema.parse(daysInput);
  const db = await getDb();
  const staffRow = await db.get<{ id: string }>(
    "SELECT id FROM staff WHERE id = ?",
    [staffId]
  );
  if (!staffRow) {
    throw new Error("ملف الموظف غير موجود.");
  }

  const now = new Date().toISOString();

  await withTransaction(async (tx) => {
    await tx.run("DELETE FROM staff_schedules WHERE staff_id = ?", [staffId]);
    for (const day of parsedDays) {
      await tx.run(
        `INSERT INTO staff_schedules (
          id, staff_id, day_of_week, is_working, start_time, end_time,
          break_start_time, break_end_time, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          staffId,
          day.day_of_week,
          day.is_working ? 1 : 0,
          day.start_time,
          day.end_time,
          day.is_working ? day.break_start_time : null,
          day.is_working ? day.break_end_time : null,
          now,
          now,
        ]
      );
    }
  });

  notifySalonChange("staff_schedules");
  return listStaffSchedules(staffId);
}

export async function listStaffBreaks(options?: {
  staffId?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<StaffBreak[]> {
  const db = await getDb();
  const conditions: string[] = [];
  const params: string[] = [];

  if (options?.staffId) {
    conditions.push("b.staff_id = ?");
    params.push(options.staffId);
  }
  if (options?.fromDate) {
    conditions.push("b.break_date >= ?");
    params.push(options.fromDate);
  }
  if (options?.toDate) {
    conditions.push("b.break_date <= ?");
    params.push(options.toDate);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = await db.all<RawBreakRow>(
    `SELECT
      b.*,
      s.full_name AS staff_full_name,
      s.calendar_color AS staff_calendar_color,
      s.is_active AS staff_is_active
    FROM staff_breaks b
    JOIN staff s ON s.id = b.staff_id
    ${whereClause}
    ORDER BY b.break_date ASC, b.start_time ASC`,
    params
  );

  return rows.map(mapBreakRow);
}

export async function createStaffBreak(
  input: StaffBreakInput
): Promise<StaffBreak> {
  const parsed = staffBreakSchema.parse(input);
  const db = await getDb();

  const staffRow = await db.get<{ id: string }>(
    "SELECT id FROM staff WHERE id = ?",
    [parsed.staff_id]
  );
  if (!staffRow) {
    throw new Error("ملف الموظف غير موجود.");
  }

  const conflict = await db.get<{
    start_time: string;
    end_time: string;
    client_name: string;
  }>(
    `SELECT a.start_time, a.end_time, c.full_name AS client_name
     FROM appointments a
     JOIN clients c ON c.id = a.client_id
     WHERE a.staff_id = ?
       AND a.appointment_date = ?
       AND a.status = 'scheduled'
       AND a.start_time < ?
       AND a.end_time > ?
     LIMIT 1`,
    [parsed.staff_id, parsed.break_date, parsed.end_time, parsed.start_time]
  );

  if (conflict) {
    throw new Error(
      `يوجد موعد مجدول يتعارض مع وقت الاستراحة (${conflict.client_name}: ${conflict.start_time} - ${conflict.end_time}).`
    );
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO staff_breaks (
      id, staff_id, break_date, start_time, end_time, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      parsed.staff_id,
      parsed.break_date,
      parsed.start_time,
      parsed.end_time,
      parsed.notes || null,
      now,
      now,
    ]
  );

  notifySalonChange("staff_schedules");
  const rows = await db.all<RawBreakRow>(
    `SELECT
      b.*,
      s.full_name AS staff_full_name,
      s.calendar_color AS staff_calendar_color,
      s.is_active AS staff_is_active
    FROM staff_breaks b
    JOIN staff s ON s.id = b.staff_id
    WHERE b.id = ?`,
    [id]
  );
  return mapBreakRow(rows[0]);
}

export async function deleteStaffBreak(id: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get<{ id: string }>(
    "SELECT id FROM staff_breaks WHERE id = ?",
    [id]
  );
  if (!existing) {
    throw new Error("سجل الاستراحة غير موجود.");
  }
  await db.run("DELETE FROM staff_breaks WHERE id = ?", [id]);
  notifySalonChange("staff_schedules");
}
