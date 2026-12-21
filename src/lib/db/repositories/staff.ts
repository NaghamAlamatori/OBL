import crypto from "node:crypto";
import { z } from "zod";
import { getDb, type DbClient } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import { getTodayIsoDate, validateBirthDate } from "@/lib/utils";
import type { Staff } from "@/types/database";

const staffSchema = z.object({
  full_name: z.string().trim().min(2, "اسم الموظف مطلوب (حرفان على الأقل)."),
  date_of_birth: z
    .string()
    .trim()
    .optional()
    .nullable()
    .superRefine((val, ctx) => {
      if (!val) return;
      const err = validateBirthDate(val, "9999-12-31");
      if (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: err,
        });
      }
    }),
  date_of_joining: z.string().trim().optional().nullable(),
  mobile_number: z.string().trim().optional().nullable(),
  email: z
    .string()
    .trim()
    .email("صيغة البريد الإلكتروني غير صحيحة.")
    .optional()
    .or(z.literal(""))
    .nullable(),
  notes: z.string().trim().optional().nullable(),
  calendar_color: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, "صيغة اللون غير صالحة (Hex).")
    .default("#8FA8BD"),
  is_active: z.boolean().optional().default(true),
});

export type StaffInput = z.input<typeof staffSchema>;

interface RawStaffRow extends Record<string, unknown> {
  id: string;
  full_name: string;
  date_of_birth: string | null;
  date_of_joining: string | null;
  mobile_number: string | null;
  email: string | null;
  notes: string | null;
  calendar_color: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function mapStaffRow(row: RawStaffRow): Staff {
  return {
    id: row.id,
    full_name: row.full_name,
    date_of_birth: row.date_of_birth ?? null,
    date_of_joining: row.date_of_joining ?? null,
    mobile_number: row.mobile_number ?? null,
    email: row.email ?? null,
    notes: row.notes ?? null,
    calendar_color: row.calendar_color,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listStaff(options?: {
  activeOnly?: boolean;
}): Promise<Staff[]> {
  const db = await getDb();
  const sql = options?.activeOnly
    ? "SELECT * FROM staff WHERE is_active = 1 ORDER BY full_name ASC"
    : "SELECT * FROM staff ORDER BY is_active DESC, full_name ASC";
  const rows = await db.all<RawStaffRow>(sql);
  return rows.map(mapStaffRow);
}

export async function getStaffById(id: string): Promise<Staff | null> {
  const db = await getDb();
  const row = await db.get<RawStaffRow>("SELECT * FROM staff WHERE id = ?", [
    id,
  ]);
  return row ? mapStaffRow(row) : null;
}

async function assertValidStaffBirthDate(
  db: DbClient,
  dateOfBirth: string | null | undefined
): Promise<void> {
  if (!dateOfBirth) return;
  const settingsRow = await db.get<{ timezone?: string }>(
    "SELECT timezone FROM salon_settings WHERE id = 1"
  );
  const today = getTodayIsoDate(settingsRow?.timezone);
  const err = validateBirthDate(dateOfBirth, today);
  if (err) {
    throw new Error(err);
  }
}

export async function createStaff(input: StaffInput): Promise<Staff> {
  const parsed = staffSchema.parse(input);
  const db = await getDb();
  await assertValidStaffBirthDate(db, parsed.date_of_birth);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO staff (
      id, full_name, date_of_birth, date_of_joining, mobile_number,
      email, notes, calendar_color, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      parsed.full_name,
      parsed.date_of_birth || null,
      parsed.date_of_joining || null,
      parsed.mobile_number || null,
      parsed.email || null,
      parsed.notes || null,
      parsed.calendar_color,
      parsed.is_active ? 1 : 0,
      now,
      now,
    ]
  );

  notifySalonChange("staff");
  return (await getStaffById(id))!;
}

export async function updateStaff(
  id: string,
  input: Partial<StaffInput>
): Promise<Staff> {
  const existing = await getStaffById(id);
  if (!existing) {
    throw new Error("الموظف غير موجود.");
  }

  const parsed = staffSchema.parse({
    full_name: input.full_name ?? existing.full_name,
    date_of_birth:
      input.date_of_birth !== undefined
        ? input.date_of_birth
        : existing.date_of_birth,
    date_of_joining:
      input.date_of_joining !== undefined
        ? input.date_of_joining
        : existing.date_of_joining,
    mobile_number:
      input.mobile_number !== undefined
        ? input.mobile_number
        : existing.mobile_number,
    email: input.email !== undefined ? input.email : existing.email,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    calendar_color: input.calendar_color ?? existing.calendar_color,
    is_active:
      input.is_active !== undefined ? input.is_active : existing.is_active,
  });

  const db = await getDb();
  await assertValidStaffBirthDate(db, parsed.date_of_birth);
  const now = new Date().toISOString();

  await db.run(
    `UPDATE staff SET
      full_name = ?,
      date_of_birth = ?,
      date_of_joining = ?,
      mobile_number = ?,
      email = ?,
      notes = ?,
      calendar_color = ?,
      is_active = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      parsed.full_name,
      parsed.date_of_birth || null,
      parsed.date_of_joining || null,
      parsed.mobile_number || null,
      parsed.email || null,
      parsed.notes || null,
      parsed.calendar_color,
      parsed.is_active ? 1 : 0,
      now,
      id,
    ]
  );

  notifySalonChange("staff");
  return (await getStaffById(id))!;
}

export async function toggleStaffActive(
  id: string,
  isActive: boolean
): Promise<Staff> {
  return updateStaff(id, { is_active: isActive });
}

export async function deleteStaff(id: string): Promise<void> {
  const db = await getDb();
  const existing = await getStaffById(id);
  if (!existing) {
    throw new Error("ملف الموظف غير موجود.");
  }

  const apptCount = await db.get<{ count: number }>(
    "SELECT COUNT(*) AS count FROM appointments WHERE staff_id = ?",
    [id]
  );

  if (Number(apptCount?.count ?? 0) > 0) {
    throw new Error(
      "لا يمكن حذف الموظف لوجود مواعيد مرتبطة به؛ يمكنك إيقافه بدلاً من ذلك."
    );
  }

  await db.run("DELETE FROM staff_schedules WHERE staff_id = ?", [id]);
  await db.run("DELETE FROM staff_breaks WHERE staff_id = ?", [id]);
  await db.run("DELETE FROM staff_off_days WHERE staff_id = ?", [id]);
  await db.run("DELETE FROM staff WHERE id = ?", [id]);
  notifySalonChange("staff");
}

export async function getStaffProfileStats(staffId: string) {
  const db = await getDb();
  const row = await db.get<Record<string, number>>(
    `SELECT
      COUNT(*) AS total_appointments,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_appointments,
      SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_appointments,
      SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END) AS no_show_appointments,
      COALESCE(SUM(CASE WHEN status = 'completed' THEN final_price ELSE 0 END), 0) AS total_revenue
    FROM appointments
    WHERE staff_id = ?`,
    [staffId]
  );

  return {
    totalAppointments: Number(row?.total_appointments ?? 0),
    completedAppointments: Number(row?.completed_appointments ?? 0),
    cancelledAppointments: Number(row?.cancelled_appointments ?? 0),
    noShowAppointments: Number(row?.no_show_appointments ?? 0),
    totalRevenue: Number(row?.total_revenue ?? 0),
  };
}
