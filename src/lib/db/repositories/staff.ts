import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlainRow, toPlainRows } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import type { Staff } from "@/types/database";

const staffSchema = z.object({
  full_name: z.string().trim().min(2, "اسم الموظف مطلوب (حرفان على الأقل)."),
  date_of_birth: z.string().trim().optional().nullable(),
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

export function listStaff(options?: { activeOnly?: boolean }): Staff[] {
  const db = getDb();
  const sql = options?.activeOnly
    ? "SELECT * FROM staff WHERE is_active = 1 ORDER BY full_name ASC"
    : "SELECT * FROM staff ORDER BY is_active DESC, full_name ASC";
  const rows = toPlainRows<RawStaffRow>(db.prepare(sql).all());
  return rows.map(mapStaffRow);
}

export function getStaffById(id: string): Staff | null {
  const db = getDb();
  const row = toPlainRow<RawStaffRow>(
    db.prepare("SELECT * FROM staff WHERE id = ?").get(id)
  );
  return row ? mapStaffRow(row) : null;
}

export function createStaff(input: StaffInput): Staff {
  const parsed = staffSchema.parse(input);
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO staff (
      id, full_name, date_of_birth, date_of_joining, mobile_number,
      email, notes, calendar_color, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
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
    now
  );

  notifySalonChange("staff");
  return getStaffById(id)!;
}

export function updateStaff(id: string, input: Partial<StaffInput>): Staff {
  const existing = getStaffById(id);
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

  const db = getDb();
  const now = new Date().toISOString();

  db.prepare(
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
     WHERE id = ?`
  ).run(
    parsed.full_name,
    parsed.date_of_birth || null,
    parsed.date_of_joining || null,
    parsed.mobile_number || null,
    parsed.email || null,
    parsed.notes || null,
    parsed.calendar_color,
    parsed.is_active ? 1 : 0,
    now,
    id
  );

  notifySalonChange("staff");
  return getStaffById(id)!;
}

export function toggleStaffActive(id: string, isActive: boolean): Staff {
  return updateStaff(id, { is_active: isActive });
}

export function deleteStaff(id: string): void {
  const db = getDb();
  const existing = getStaffById(id);
  if (!existing) {
    throw new Error("ملف الموظف غير موجود.");
  }

  const apptCount = db
    .prepare("SELECT COUNT(*) AS count FROM appointments WHERE staff_id = ?")
    .get(id) as { count: number } | undefined;

  if ((apptCount?.count ?? 0) > 0) {
    throw new Error(
      "لا يمكن حذف الموظف لوجود مواعيد مرتبطة به؛ يمكنك إيقافه بدلاً من ذلك."
    );
  }

  db.prepare("DELETE FROM staff_off_days WHERE staff_id = ?").run(id);
  db.prepare("DELETE FROM staff WHERE id = ?").run(id);
  notifySalonChange("staff");
}

export function getStaffProfileStats(staffId: string) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        COUNT(*) AS total_appointments,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_appointments,
        SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled_appointments,
        SUM(CASE WHEN status = 'no_show' THEN 1 ELSE 0 END) AS no_show_appointments,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN final_price ELSE 0 END), 0) AS total_revenue
      FROM appointments
      WHERE staff_id = ?`
    )
    .get(staffId) as Record<string, number> | undefined;

  return {
    totalAppointments: Number(row?.total_appointments ?? 0),
    completedAppointments: Number(row?.completed_appointments ?? 0),
    cancelledAppointments: Number(row?.cancelled_appointments ?? 0),
    noShowAppointments: Number(row?.no_show_appointments ?? 0),
    totalRevenue: Number(row?.total_revenue ?? 0),
  };
}
