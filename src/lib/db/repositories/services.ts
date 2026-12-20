import crypto from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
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

export async function listServices(options?: {
  activeOnly?: boolean;
  query?: string;
}): Promise<Service[]> {
  const db = await getDb();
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

  const rows = await db.all<RawServiceRow>(
    `SELECT * FROM services ${whereClause} ORDER BY is_active DESC, name ASC`,
    params
  );
  return rows.map(mapServiceRow);
}

export async function getServiceById(id: string): Promise<Service | null> {
  const db = await getDb();
  const row = await db.get<RawServiceRow>(
    "SELECT * FROM services WHERE id = ?",
    [id]
  );
  return row ? mapServiceRow(row) : null;
}

export async function createService(input: ServiceInput): Promise<Service> {
  const parsed = serviceSchema.parse(input);
  const db = await getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  await db.run(
    `INSERT INTO services (
      id, name, description, default_price, duration_minutes,
      is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      parsed.name,
      parsed.description || null,
      parsed.default_price,
      parsed.duration_minutes,
      parsed.is_active ? 1 : 0,
      now,
      now,
    ]
  );

  notifySalonChange("services");
  return (await getServiceById(id))!;
}

export async function updateService(
  id: string,
  input: Partial<ServiceInput>
): Promise<Service> {
  const existing = await getServiceById(id);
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

  const db = await getDb();
  const now = new Date().toISOString();

  await db.run(
    `UPDATE services SET
      name = ?,
      description = ?,
      default_price = ?,
      duration_minutes = ?,
      is_active = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      parsed.name,
      parsed.description || null,
      parsed.default_price,
      parsed.duration_minutes,
      parsed.is_active ? 1 : 0,
      now,
      id,
    ]
  );

  notifySalonChange("services");
  return (await getServiceById(id))!;
}

export async function toggleServiceActive(
  id: string,
  isActive: boolean
): Promise<Service> {
  return updateService(id, { is_active: isActive });
}

export async function deleteService(id: string): Promise<void> {
  const db = await getDb();
  const existing = await getServiceById(id);
  if (!existing) {
    throw new Error("الخدمة غير موجودة.");
  }

  const usageCount = await db.get<{ count: number }>(
    "SELECT COUNT(*) AS count FROM appointment_services WHERE service_id = ?",
    [id]
  );

  if (Number(usageCount?.count ?? 0) > 0) {
    throw new Error(
      "لا يمكن حذف الخدمة لوجود مواعيد مرتبطة بها؛ يمكنك أرشفتها بدلاً من ذلك."
    );
  }

  await db.run("DELETE FROM services WHERE id = ?", [id]);
  notifySalonChange("services");
}
