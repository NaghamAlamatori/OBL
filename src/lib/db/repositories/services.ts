import crypto from "node:crypto";
import { z } from "zod";
import { getDb, toPlainRow, toPlainRows } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import type { Service } from "@/types/database";

const serviceSchema = z.object({
  name: z.string().trim().min(2, "اسم الخدمة مطلوب (حرفان على الأقل)."),
  description: z.string().trim().optional().nullable(),
  default_price: z.coerce
    .number()
    .min(0, "السعر الافتراضي لا يمكن أن يكون سالباً."),
  duration_minutes: z.coerce
    .number()
    .int("المدة يجب أن تكون بالدقائق الصحيحة.")
    .min(5, "مدة الخدمة يجب أن لا تقل عن ٥ دقائق."),
  is_active: z.boolean().optional().default(true),
});

export type ServiceInput = z.input<typeof serviceSchema>;

interface RawServiceRow extends Record<string, unknown> {
  id: string;
  name: string;
  description: string | null;
  default_price: number;
  duration_minutes: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function mapServiceRow(row: RawServiceRow): Service {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    default_price: Number(row.default_price),
    duration_minutes: Number(row.duration_minutes),
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function listServices(options?: {
  activeOnly?: boolean;
  query?: string;
}): Service[] {
  const db = getDb();
  const conditions: string[] = [];
  const params: string[] = [];

  if (options?.activeOnly) {
    conditions.push("is_active = 1");
  }
  if (options?.query?.trim()) {
    const pattern = `%${options.query.trim()}%`;
    conditions.push("(name LIKE ? OR COALESCE(description, '') LIKE ?)");
    params.push(pattern, pattern);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = toPlainRows<RawServiceRow>(
    db
      .prepare(
        `SELECT * FROM services ${whereClause} ORDER BY is_active DESC, name ASC`
      )
      .all(...params)
  );
  return rows.map(mapServiceRow);
}

export function getServiceById(id: string): Service | null {
  const db = getDb();
  const row = toPlainRow<RawServiceRow>(
    db.prepare("SELECT * FROM services WHERE id = ?").get(id)
  );
  return row ? mapServiceRow(row) : null;
}

export function createService(input: ServiceInput): Service {
  const parsed = serviceSchema.parse(input);
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO services (
      id, name, description, default_price, duration_minutes,
      is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.name,
    parsed.description || null,
    parsed.default_price,
    parsed.duration_minutes,
    parsed.is_active ? 1 : 0,
    now,
    now
  );

  notifySalonChange("services");
  return getServiceById(id)!;
}

export function updateService(
  id: string,
  input: Partial<ServiceInput>
): Service {
  const existing = getServiceById(id);
  if (!existing) {
    throw new Error("الخدمة غير موجودة.");
  }

  const parsed = serviceSchema.parse({
    name: input.name ?? existing.name,
    description:
      input.description !== undefined ? input.description : existing.description,
    default_price:
      input.default_price !== undefined
        ? input.default_price
        : existing.default_price,
    duration_minutes:
      input.duration_minutes !== undefined
        ? input.duration_minutes
        : existing.duration_minutes,
    is_active:
      input.is_active !== undefined ? input.is_active : existing.is_active,
  });

  const db = getDb();
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE services SET
      name = ?,
      description = ?,
      default_price = ?,
      duration_minutes = ?,
      is_active = ?,
      updated_at = ?
     WHERE id = ?`
  ).run(
    parsed.name,
    parsed.description || null,
    parsed.default_price,
    parsed.duration_minutes,
    parsed.is_active ? 1 : 0,
    now,
    id
  );

  notifySalonChange("services");
  return getServiceById(id)!;
}

export function toggleServiceActive(id: string, isActive: boolean): Service {
  return updateService(id, { is_active: isActive });
}

export function deleteService(id: string): void {
  const db = getDb();
  const existing = getServiceById(id);
  if (!existing) {
    throw new Error("الخدمة غير موجودة.");
  }

  const usageCount = db
    .prepare(
      "SELECT COUNT(*) AS count FROM appointment_services WHERE service_id = ?"
    )
    .get(id) as { count: number } | undefined;

  if ((usageCount?.count ?? 0) > 0) {
    throw new Error(
      "لا يمكن حذف الخدمة لوجود مواعيد مرتبطة بها؛ يمكنك أرشفتها بدلاً من ذلك."
    );
  }

  db.prepare("DELETE FROM services WHERE id = ?").run(id);
  notifySalonChange("services");
}
