import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import type { SalonSettings } from "@/types/database";

const timeStringSchema = z.preprocess(
  (val) => (typeof val === "string" ? val.trim().slice(0, 5) : val),
  z.string().regex(/^\d{2}:\d{2}$/, "صيغة الوقت غير صالحة.")
);

const settingsSchema = z
  .object({
    lounge_name: z.string().trim().min(2, "اسم الصالون مطلوب."),
    currency_code: z.string().trim().min(2).max(10).optional(),
    currency_symbol: z.string().trim().min(1).max(10).optional(),
    timezone: z.string().trim().min(2).optional(),
    work_start_time: timeStringSchema,
    work_end_time: timeStringSchema,
    default_duration_minutes: z.coerce.number().int().min(10).max(480).optional(),
    default_calendar_view: z.enum([
      "timeGridDay",
      "timeGridWeek",
      "dayGridMonth",
    ]),
    slot_interval_minutes: z.coerce
      .number()
      .refine((v) => v === 15 || v === 30 || v === 60, {
        message: "الفاصل الزمني يجب أن يكون ١٥ أو ٣٠ أو ٦٠ دقيقة.",
      }),
  })
  .refine((d) => d.work_end_time > d.work_start_time, {
    message: "وقت نهاية العمل يجب أن يكون بعد وقت البداية.",
    path: ["work_end_time"],
  });

export type SalonSettingsInput = z.input<typeof settingsSchema>;

interface RawSettingsRow extends Record<string, unknown> {
  id: number;
  lounge_name: string;
  currency_code: string;
  currency_symbol: string;
  timezone: string;
  work_start_time: string;
  work_end_time: string;
  default_duration_minutes: number;
  default_calendar_view: "timeGridDay" | "timeGridWeek" | "dayGridMonth";
  slot_interval_minutes: 15 | 30 | 60;
  updated_at: string;
}

export async function getSalonSettings(): Promise<SalonSettings> {
  const db = await getDb();
  const row = await db.get<RawSettingsRow>(
    "SELECT * FROM salon_settings WHERE id = 1"
  );

  if (!row) {
    throw new Error("إعدادات الصالون غير مهيأة.");
  }

  return {
    id: Number(row.id),
    lounge_name: row.lounge_name,
    currency_code: row.currency_code,
    currency_symbol: row.currency_symbol,
    timezone: row.timezone,
    work_start_time: row.work_start_time,
    work_end_time: row.work_end_time,
    default_duration_minutes: Number(row.default_duration_minutes),
    default_calendar_view: row.default_calendar_view,
    slot_interval_minutes: Number(row.slot_interval_minutes) as 15 | 30 | 60,
    updated_at: row.updated_at,
  };
}

export async function updateSalonSettings(
  input: SalonSettingsInput
): Promise<SalonSettings> {
  const existing = await getSalonSettings();
  const parsed = settingsSchema.parse(input);
  const db = await getDb();
  const now = new Date().toISOString();

  await db.run(
    `UPDATE salon_settings SET
      lounge_name = ?,
      currency_code = ?,
      currency_symbol = ?,
      timezone = ?,
      work_start_time = ?,
      work_end_time = ?,
      default_duration_minutes = ?,
      default_calendar_view = ?,
      slot_interval_minutes = ?,
      updated_at = ?
    WHERE id = 1`,
    [
      parsed.lounge_name,
      parsed.currency_code ?? existing.currency_code,
      parsed.currency_symbol ?? existing.currency_symbol,
      parsed.timezone ?? existing.timezone,
      parsed.work_start_time,
      parsed.work_end_time,
      parsed.default_duration_minutes ?? existing.default_duration_minutes,
      parsed.default_calendar_view,
      parsed.slot_interval_minutes,
      now,
    ]
  );

  notifySalonChange("settings");
  return getSalonSettings();
}

export async function exportFullBackupJson() {
  const db = await getDb();
  const [
    settings,
    staff,
    clients,
    services,
    staff_off_days,
    appointments,
    appointment_services,
  ] = await Promise.all([
    getSalonSettings(),
    db.all("SELECT * FROM staff ORDER BY created_at ASC"),
    db.all("SELECT * FROM clients ORDER BY created_at ASC"),
    db.all("SELECT * FROM services ORDER BY created_at ASC"),
    db.all("SELECT * FROM staff_off_days ORDER BY start_date ASC"),
    db.all(
      "SELECT * FROM appointments ORDER BY appointment_date ASC, start_time ASC"
    ),
    db.all("SELECT * FROM appointment_services ORDER BY created_at ASC"),
  ]);

  return {
    exported_at: new Date().toISOString(),
    settings,
    staff,
    clients,
    services,
    staff_off_days,
    appointments,
    appointment_services,
  };
}

export async function createSqliteSnapshotBackup(
  targetFilePath?: string
): Promise<string> {
  const db = await getDb();
  if (db.dialect !== "sqlite") {
    throw new Error(
      "النسخ الاحتياطي بصيغة SQLite متاح فقط عند استخدام قاعدة بيانات SQLite؛ يرجى استخدام تصدير JSON."
    );
  }
  const backupDir = path.join(process.cwd(), "data", "backups");
  if (!fs.existsSync(backupDir)) {
    fs.mkdirSync(backupDir, { recursive: true });
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const destination =
    targetFilePath ?? path.join(backupDir, `oliver-backup-${stamp}.db`);
  const escapedPath = destination.replace(/'/g, "''");
  await db.exec(`VACUUM INTO '${escapedPath}';`);
  return destination;
}
