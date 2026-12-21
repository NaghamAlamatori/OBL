import crypto from "node:crypto";
import { z } from "zod";
import { getDb, type DbClient } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import {
  getTodayIsoDate,
  normalizePhoneDigits,
  validateBirthDate,
} from "@/lib/utils";
import type { Client } from "@/types/database";

const clientSchema = z.object({
  full_name: z
    .string({
      required_error: "اسم العميل مطلوب (حرفان على الأقل).",
      invalid_type_error: "اسم العميل مطلوب (حرفان على الأقل).",
    })
    .trim()
    .min(2, "اسم العميل مطلوب (حرفان على الأقل)."),
  mobile_number: z
    .string({
      required_error: "رقم الجوال مطلوب.",
      invalid_type_error: "رقم الجوال مطلوب.",
    })
    .trim()
    .min(6, "رقم الجوال مطلوب.")
    .refine(
      (val) => normalizePhoneDigits(val).length >= 6,
      "رقم الجوال يجب أن يحتوي على ٦ أرقام على الأقل."
    ),
  email: z
    .string({
      required_error: "البريد الإلكتروني مطلوب.",
      invalid_type_error: "البريد الإلكتروني مطلوب.",
    })
    .trim()
    .min(1, "البريد الإلكتروني مطلوب.")
    .email("صيغة البريد الإلكتروني غير صحيحة."),
  date_of_birth: z
    .string({
      required_error: "تاريخ الميلاد مطلوب.",
      invalid_type_error: "تاريخ الميلاد مطلوب.",
    })
    .trim()
    .min(1, "تاريخ الميلاد مطلوب.")
    .superRefine((val, ctx) => {
      const err = validateBirthDate(val, "9999-12-31");
      if (err) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: err,
        });
      }
    }),
  notes: z.string().trim().optional().nullable(),
  admin_notes: z.string().trim().optional().nullable(),
  is_archived: z.boolean().optional().default(false),
});

const clientMetaPatchSchema = z.object({
  admin_notes: z.string().trim().optional().nullable(),
  is_archived: z.boolean().optional(),
});

async function assertValidBirthDateForSalon(
  db: DbClient,
  dateOfBirth: string
): Promise<void> {
  const settingsRow = await db.get<{ timezone?: string }>(
    "SELECT timezone FROM salon_settings WHERE id = 1"
  );
  const today = getTodayIsoDate(settingsRow?.timezone);
  const err = validateBirthDate(dateOfBirth, today);
  if (err) {
    throw new Error(err);
  }
}

export type ClientInput = z.input<typeof clientSchema>;

interface RawClientRow extends Record<string, unknown> {
  id: string;
  full_name: string;
  mobile_number: string;
  normalized_mobile: string;
  email: string | null;
  date_of_birth: string | null;
  notes: string | null;
  admin_notes?: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
  last_visit?: string | null;
  total_appointments?: number;
}

export interface ClientWithSummary extends Client {
  last_visit: string | null;
  total_appointments: number;
}

function mapClientRow(row: RawClientRow): Client {
  return {
    id: row.id,
    full_name: row.full_name,
    mobile_number: row.mobile_number,
    normalized_mobile: row.normalized_mobile,
    email: row.email ?? null,
    date_of_birth: row.date_of_birth ?? null,
    notes: row.notes ?? null,
    admin_notes: row.admin_notes ?? null,
    is_archived: Boolean(row.is_archived),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function listClients(options?: {
  query?: string;
  includeArchived?: boolean;
}): Promise<ClientWithSummary[]> {
  const db = await getDb();
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (!options?.includeArchived) {
    conditions.push("c.is_archived = 0");
  }

  const trimmed = options?.query?.trim() ?? "";
  if (trimmed) {
    const normalizedQuery = normalizePhoneDigits(trimmed);
    if (normalizedQuery) {
      conditions.push(
        "(c.full_name LIKE ? OR c.mobile_number LIKE ? OR c.normalized_mobile LIKE ? OR COALESCE(c.email, '') LIKE ?)"
      );
      const pattern = `%${trimmed}%`;
      const digitPattern = `%${normalizedQuery}%`;
      params.push(pattern, pattern, digitPattern, pattern);
    } else {
      conditions.push(
        "(c.full_name LIKE ? OR c.mobile_number LIKE ? OR COALESCE(c.email, '') LIKE ?)"
      );
      const pattern = `%${trimmed}%`;
      params.push(pattern, pattern, pattern);
    }
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = await db.all<RawClientRow>(
    `SELECT
      c.*,
      MAX(CASE WHEN a.status IN ('completed', 'scheduled') THEN a.appointment_date ELSE NULL END) AS last_visit,
      COUNT(a.id) AS total_appointments
    FROM clients c
    LEFT JOIN appointments a ON a.client_id = c.id
    ${whereClause}
    GROUP BY c.id
    ORDER BY c.is_archived ASC, c.full_name ASC`,
    params
  );

  return rows.map((row) => ({
    ...mapClientRow(row),
    last_visit: row.last_visit ?? null,
    total_appointments: Number(row.total_appointments ?? 0),
  }));
}

export async function searchClients(
  query: string,
  limit = 12
): Promise<Client[]> {
  const db = await getDb();
  const trimmed = query.trim();

  if (!trimmed) {
    const rows = await db.all<RawClientRow>(
      "SELECT * FROM clients WHERE is_archived = 0 ORDER BY updated_at DESC LIMIT ?",
      [limit]
    );
    return rows.map(mapClientRow);
  }

  const normalizedQuery = normalizePhoneDigits(trimmed);
  const pattern = `%${trimmed}%`;

  const rows = normalizedQuery
    ? await db.all<RawClientRow>(
        `SELECT * FROM clients
         WHERE is_archived = 0
           AND (full_name LIKE ? OR mobile_number LIKE ? OR normalized_mobile LIKE ? OR COALESCE(email, '') LIKE ?)
         ORDER BY full_name ASC
         LIMIT ?`,
        [pattern, pattern, `%${normalizedQuery}%`, pattern, limit]
      )
    : await db.all<RawClientRow>(
        `SELECT * FROM clients
         WHERE is_archived = 0
           AND (full_name LIKE ? OR mobile_number LIKE ? OR COALESCE(email, '') LIKE ?)
         ORDER BY full_name ASC
         LIMIT ?`,
        [pattern, pattern, pattern, limit]
      );

  return rows.map(mapClientRow);
}

export async function getClientById(id: string): Promise<Client | null> {
  const db = await getDb();
  const row = await db.get<RawClientRow>(
    "SELECT * FROM clients WHERE id = ?",
    [id]
  );
  return row ? mapClientRow(row) : null;
}

export async function findClientByNormalizedMobile(
  mobile: string
): Promise<Client | null> {
  const digits = normalizePhoneDigits(mobile);
  if (!digits) return null;
  const db = await getDb();
  const row = await db.get<RawClientRow>(
    "SELECT * FROM clients WHERE normalized_mobile = ?",
    [digits]
  );
  return row ? mapClientRow(row) : null;
}

export async function createClient(input: ClientInput): Promise<Client> {
  const parsed = clientSchema.parse(input);
  const normalized = normalizePhoneDigits(parsed.mobile_number);

  const duplicate = await findClientByNormalizedMobile(parsed.mobile_number);
  if (duplicate) {
    throw new Error(
      `يوجد ملف عميل مسجل مسبقاً بنفس رقم الهاتف (${duplicate.full_name}).`
    );
  }

  const db = await getDb();
  await assertValidBirthDateForSalon(db, parsed.date_of_birth);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO clients (
      id, full_name, mobile_number, normalized_mobile, email,
      date_of_birth, notes, is_archived, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      parsed.full_name,
      parsed.mobile_number,
      normalized,
      parsed.email,
      parsed.date_of_birth,
      parsed.notes || null,
      parsed.is_archived ? 1 : 0,
      now,
      now,
    ]
  );

  notifySalonChange("clients");
  return (await getClientById(id))!;
}

export async function updateClient(
  id: string,
  input: Partial<ClientInput>
): Promise<Client> {
  const existing = await getClientById(id);
  if (!existing) {
    throw new Error("ملف العميل غير موجود.");
  }

  const isMetaOnlyUpdate =
    input.full_name === undefined &&
    input.mobile_number === undefined &&
    input.email === undefined &&
    input.date_of_birth === undefined &&
    input.notes === undefined;

  const db = await getDb();
  const now = new Date().toISOString();

  if (isMetaOnlyUpdate) {
    const meta = clientMetaPatchSchema.parse(input);
    const nextAdminNotes =
      meta.admin_notes !== undefined
        ? meta.admin_notes || null
        : existing.admin_notes ?? null;
    const nextArchived =
      meta.is_archived !== undefined
        ? meta.is_archived
        : existing.is_archived;

    await db.run(
      `UPDATE clients SET
        admin_notes = ?,
        is_archived = ?,
        updated_at = ?
       WHERE id = ?`,
      [nextAdminNotes, nextArchived ? 1 : 0, now, id]
    );

    notifySalonChange("clients");
    return (await getClientById(id))!;
  }

  const parsed = clientSchema.parse({
    full_name: input.full_name ?? existing.full_name,
    mobile_number: input.mobile_number ?? existing.mobile_number,
    email: input.email !== undefined ? input.email : existing.email,
    date_of_birth:
      input.date_of_birth !== undefined
        ? input.date_of_birth
        : existing.date_of_birth,
    notes: input.notes !== undefined ? input.notes : existing.notes,
    admin_notes:
      input.admin_notes !== undefined
        ? input.admin_notes
        : existing.admin_notes,
    is_archived:
      input.is_archived !== undefined
        ? input.is_archived
        : existing.is_archived,
  });

  await assertValidBirthDateForSalon(db, parsed.date_of_birth);

  const normalized = normalizePhoneDigits(parsed.mobile_number);
  const duplicate = await findClientByNormalizedMobile(parsed.mobile_number);
  if (duplicate && duplicate.id !== id) {
    throw new Error(
      `رقم الهاتف مستخدم بالفعل لعميل آخر (${duplicate.full_name}).`
    );
  }

  await db.run(
    `UPDATE clients SET
      full_name = ?,
      mobile_number = ?,
      normalized_mobile = ?,
      email = ?,
      date_of_birth = ?,
      notes = ?,
      admin_notes = ?,
      is_archived = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      parsed.full_name,
      parsed.mobile_number,
      normalized,
      parsed.email,
      parsed.date_of_birth,
      parsed.notes || null,
      parsed.admin_notes || null,
      parsed.is_archived ? 1 : 0,
      now,
      id,
    ]
  );

  notifySalonChange("clients");
  return (await getClientById(id))!;
}

export async function archiveClient(
  id: string,
  isArchived: boolean
): Promise<Client> {
  return updateClient(id, { is_archived: isArchived });
}

export async function getClientProfileStats(clientId: string) {
  const db = await getDb();
  const row = await db.get<{
    total_appointments: number;
    total_spent: number;
    last_visit: string | null;
  }>(
    `SELECT
      COUNT(*) AS total_appointments,
      COALESCE(SUM(CASE WHEN status = 'completed' THEN final_price ELSE 0 END), 0) AS total_spent,
      MAX(CASE WHEN status = 'completed' THEN appointment_date ELSE NULL END) AS last_visit
    FROM appointments
    WHERE client_id = ?`,
    [clientId]
  );

  return {
    totalAppointments: Number(row?.total_appointments ?? 0),
    totalSpent: Number(row?.total_spent ?? 0),
    lastVisit: row?.last_visit ?? null,
  };
}
