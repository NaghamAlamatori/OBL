import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlainRow, toPlainRows } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import { normalizePhoneDigits } from "@/lib/utils";
import type { Client } from "@/types/database";

const clientSchema = z.object({
  full_name: z.string().trim().min(2, "اسم العميل مطلوب (حرفان على الأقل)."),
  mobile_number: z
    .string()
    .trim()
    .min(6, "رقم الجوال مطلوب.")
    .refine(
      (val) => normalizePhoneDigits(val).length >= 6,
      "رقم الجوال يجب أن يحتوي على ٦ أرقام على الأقل."
    ),
  email: z
    .string()
    .trim()
    .email("صيغة البريد الإلكتروني غير صحيحة.")
    .optional()
    .or(z.literal(""))
    .nullable(),
  date_of_birth: z.string().trim().optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  admin_notes: z.string().trim().optional().nullable(),
  is_archived: z.boolean().optional().default(false),
});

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

export function listClients(options?: {
  query?: string;
  includeArchived?: boolean;
}): ClientWithSummary[] {
  const db = getDb();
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

  const rows = toPlainRows<RawClientRow>(
    db
      .prepare(
        `SELECT
          c.*,
          MAX(CASE WHEN a.status IN ('completed', 'scheduled') THEN a.appointment_date ELSE NULL END) AS last_visit,
          COUNT(a.id) AS total_appointments
        FROM clients c
        LEFT JOIN appointments a ON a.client_id = c.id
        ${whereClause}
        GROUP BY c.id
        ORDER BY c.is_archived ASC, c.full_name ASC`
      )
      .all(...params)
  );

  return rows.map((row) => ({
    ...mapClientRow(row),
    last_visit: row.last_visit ?? null,
    total_appointments: Number(row.total_appointments ?? 0),
  }));
}

export function searchClients(query: string, limit = 12): Client[] {
  const db = getDb();
  const trimmed = query.trim();

  if (!trimmed) {
    const rows = toPlainRows<RawClientRow>(
      db
        .prepare(
          "SELECT * FROM clients WHERE is_archived = 0 ORDER BY updated_at DESC LIMIT ?"
        )
        .all(limit)
    );
    return rows.map(mapClientRow);
  }

  const normalizedQuery = normalizePhoneDigits(trimmed);
  const pattern = `%${trimmed}%`;

  const rows = toPlainRows<RawClientRow>(
    normalizedQuery
      ? db
          .prepare(
            `SELECT * FROM clients
             WHERE is_archived = 0
               AND (full_name LIKE ? OR mobile_number LIKE ? OR normalized_mobile LIKE ? OR COALESCE(email, '') LIKE ?)
             ORDER BY full_name ASC
             LIMIT ?`
          )
          .all(pattern, pattern, `%${normalizedQuery}%`, pattern, limit)
      : db
          .prepare(
            `SELECT * FROM clients
             WHERE is_archived = 0
               AND (full_name LIKE ? OR mobile_number LIKE ? OR COALESCE(email, '') LIKE ?)
             ORDER BY full_name ASC
             LIMIT ?`
          )
          .all(pattern, pattern, pattern, limit)
  );

  return rows.map(mapClientRow);
}

export function getClientById(id: string): Client | null {
  const db = getDb();
  const row = toPlainRow<RawClientRow>(
    db.prepare("SELECT * FROM clients WHERE id = ?").get(id)
  );
  return row ? mapClientRow(row) : null;
}

export function findClientByNormalizedMobile(mobile: string): Client | null {
  const digits = normalizePhoneDigits(mobile);
  if (!digits) return null;
  const db = getDb();
  const row = toPlainRow<RawClientRow>(
    db.prepare("SELECT * FROM clients WHERE normalized_mobile = ?").get(digits)
  );
  return row ? mapClientRow(row) : null;
}

export function createClient(input: ClientInput): Client {
  const parsed = clientSchema.parse(input);
  const normalized = normalizePhoneDigits(parsed.mobile_number);

  const duplicate = findClientByNormalizedMobile(parsed.mobile_number);
  if (duplicate) {
    throw new Error(
      `يوجد ملف عميل مسجل مسبقاً بنفس رقم الهاتف (${duplicate.full_name}).`
    );
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO clients (
      id, full_name, mobile_number, normalized_mobile, email,
      date_of_birth, notes, is_archived, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.full_name,
    parsed.mobile_number,
    normalized,
    parsed.email || null,
    parsed.date_of_birth || null,
    parsed.notes || null,
    parsed.is_archived ? 1 : 0,
    now,
    now
  );

  notifySalonChange("clients");
  return getClientById(id)!;
}

export function updateClient(id: string, input: Partial<ClientInput>): Client {
  const existing = getClientById(id);
  if (!existing) {
    throw new Error("ملف العميل غير موجود.");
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

  const normalized = normalizePhoneDigits(parsed.mobile_number);
  const duplicate = findClientByNormalizedMobile(parsed.mobile_number);
  if (duplicate && duplicate.id !== id) {
    throw new Error(
      `رقم الهاتف مستخدم بالفعل لعميل آخر (${duplicate.full_name}).`
    );
  }

  const db = getDb();
  const now = new Date().toISOString();

  db.prepare(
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
     WHERE id = ?`
  ).run(
    parsed.full_name,
    parsed.mobile_number,
    normalized,
    parsed.email || null,
    parsed.date_of_birth || null,
    parsed.notes || null,
    parsed.admin_notes || null,
    parsed.is_archived ? 1 : 0,
    now,
    id
  );

  notifySalonChange("clients");
  return getClientById(id)!;
}

export function archiveClient(id: string, isArchived: boolean): Client {
  return updateClient(id, { is_archived: isArchived });
}

export function getClientProfileStats(clientId: string) {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT
        COUNT(*) AS total_appointments,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN final_price ELSE 0 END), 0) AS total_spent,
        MAX(CASE WHEN status = 'completed' THEN appointment_date ELSE NULL END) AS last_visit
      FROM appointments
      WHERE client_id = ?`
    )
    .get(clientId) as
    | {
        total_appointments: number;
        total_spent: number;
        last_visit: string | null;
      }
    | undefined;

  return {
    totalAppointments: Number(row?.total_appointments ?? 0),
    totalSpent: Number(row?.total_spent ?? 0),
    lastVisit: row?.last_visit ?? null,
  };
}
