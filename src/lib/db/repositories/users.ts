import crypto from "node:crypto";
import { z } from "zod";
import { getDb, type DbClient } from "@/lib/db";
import { notifySalonChange } from "@/lib/events/realtime";
import { hashPassword, verifyPasswordHash } from "@/lib/password";
import type { AppUser, UserRole } from "@/types/database";

const usernameSchema = z
  .string({
    required_error: "اسم المستخدم مطلوب.",
    invalid_type_error: "اسم المستخدم مطلوب.",
  })
  .trim()
  .toLowerCase()
  .min(3, "اسم المستخدم يجب أن يكون ٣ أحرف على الأقل.")
  .max(50, "اسم المستخدم طويل جداً.")
  .regex(
    /^[a-z0-9._-]+$/,
    "اسم المستخدم يجب أن يحتوي على أحرف إنجليزية صغيرة أو أرقام أو (. _ -) فقط."
  );

const displayNameSchema = z
  .string({
    required_error: "الاسم المعروض مطلوب.",
    invalid_type_error: "الاسم المعروض مطلوب.",
  })
  .trim()
  .min(2, "الاسم المعروض مطلوب (حرفان على الأقل).")
  .max(100, "الاسم المعروض طويل جداً.");

const passwordSchema = z
  .string({
    required_error: "كلمة المرور مطلوبة.",
    invalid_type_error: "كلمة المرور مطلوبة.",
  })
  .min(6, "كلمة المرور يجب أن تكون ٦ أحرف على الأقل.")
  .max(128, "كلمة المرور طويلة جداً.");

const roleSchema = z.enum(["admin", "reception"], {
  errorMap: () => ({ message: "الدور غير صالح." }),
});

const createUserSchema = z.object({
  username: usernameSchema,
  display_name: displayNameSchema,
  password: passwordSchema,
  role: roleSchema.default("reception"),
  is_active: z.boolean().optional().default(true),
});

const updateUserSchema = z.object({
  username: usernameSchema.optional(),
  display_name: displayNameSchema.optional(),
  password: z
    .union([passwordSchema, z.literal("")])
    .optional()
    .transform((val) => (val === "" ? undefined : val)),
  role: roleSchema.optional(),
  is_active: z.boolean().optional(),
});

export type CreateUserInput = z.input<typeof createUserSchema>;
export type UpdateUserInput = z.input<typeof updateUserSchema>;

interface RawUserRow extends Record<string, unknown> {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  role: UserRole;
  is_active: number;
  created_at: string;
  updated_at: string;
}

function mapUserRow(row: RawUserRow): AppUser {
  return {
    id: row.id,
    username: row.username,
    display_name: row.display_name,
    role: row.role,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function countOtherActiveAdmins(
  db: DbClient,
  excludeUserId: string
): Promise<number> {
  const row = await db.get<{ count: number }>(
    "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?",
    [excludeUserId]
  );
  return Number(row?.count ?? 0);
}

export async function listUsers(): Promise<AppUser[]> {
  const db = await getDb();
  const rows = await db.all<RawUserRow>(
    `SELECT id, username, display_name, role, is_active, created_at, updated_at
     FROM users
     ORDER BY CASE WHEN role = 'admin' THEN 0 ELSE 1 END, is_active DESC, username ASC`
  );
  return rows.map(mapUserRow);
}

export async function getUserById(id: string): Promise<AppUser | null> {
  const db = await getDb();
  const row = await db.get<RawUserRow>(
    "SELECT id, username, display_name, role, is_active, created_at, updated_at FROM users WHERE id = ?",
    [id]
  );
  return row ? mapUserRow(row) : null;
}

export async function getUserByUsername(
  username: string
): Promise<AppUser | null> {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return null;
  const db = await getDb();
  const row = await db.get<RawUserRow>(
    "SELECT id, username, display_name, role, is_active, created_at, updated_at FROM users WHERE username = ?",
    [normalized]
  );
  return row ? mapUserRow(row) : null;
}

export async function verifyUserPassword(
  username: string,
  password: string
): Promise<AppUser | null> {
  const normalized = username.trim().toLowerCase();
  if (!normalized || !password) return null;
  const db = await getDb();
  const row = await db.get<RawUserRow>(
    "SELECT * FROM users WHERE username = ?",
    [normalized]
  );
  if (!row || !row.is_active) return null;
  if (!verifyPasswordHash(password, row.password_hash)) return null;
  return mapUserRow(row);
}

export async function createUser(input: CreateUserInput): Promise<AppUser> {
  const parsed = createUserSchema.parse(input);
  const existing = await getUserByUsername(parsed.username);
  if (existing) {
    throw new Error(`اسم المستخدم "${parsed.username}" مستخدم بالفعل.`);
  }

  const db = await getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const passwordHash = hashPassword(parsed.password);

  await db.run(
    `INSERT INTO users (
      id, username, display_name, password_hash, role, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      parsed.username,
      parsed.display_name,
      passwordHash,
      parsed.role,
      parsed.is_active ? 1 : 0,
      now,
      now,
    ]
  );

  notifySalonChange("users");
  return (await getUserById(id))!;
}

export async function updateUser(
  id: string,
  input: UpdateUserInput,
  actingUsername?: string
): Promise<AppUser> {
  const existing = await getUserById(id);
  if (!existing) {
    throw new Error("حساب المستخدم غير موجود.");
  }

  const parsed = updateUserSchema.parse(input);
  const nextUsername = parsed.username ?? existing.username;
  const nextDisplayName = parsed.display_name ?? existing.display_name;
  const nextRole = parsed.role ?? existing.role;
  const nextIsActive =
    parsed.is_active !== undefined ? parsed.is_active : existing.is_active;

  if (nextUsername !== existing.username) {
    const dup = await getUserByUsername(nextUsername);
    if (dup && dup.id !== id) {
      throw new Error(`اسم المستخدم "${nextUsername}" مستخدم بالفعل.`);
    }
  }

  const normalizedActor = actingUsername?.trim().toLowerCase();
  if (normalizedActor && normalizedActor === existing.username) {
    if (!nextIsActive) {
      throw new Error("لا يمكنك تعطيل حسابك الشخصي أثناء تسجيل الدخول.");
    }
    if (existing.role === "admin" && nextRole !== "admin") {
      throw new Error(
        "لا يمكنك تخفيض صلاحية حسابك الشخصي أثناء تسجيل الدخول."
      );
    }
  }

  const db = await getDb();

  if (
    existing.role === "admin" &&
    existing.is_active &&
    (nextRole !== "admin" || !nextIsActive)
  ) {
    const otherAdmins = await countOtherActiveAdmins(db, id);
    if (otherAdmins === 0) {
      throw new Error("يجب الإبقاء على مدير نظام نشط واحد على الأقل.");
    }
  }

  const now = new Date().toISOString();

  if (parsed.password !== undefined) {
    const passwordHash = hashPassword(parsed.password);
    await db.run(
      `UPDATE users SET
        username = ?,
        display_name = ?,
        password_hash = ?,
        role = ?,
        is_active = ?,
        updated_at = ?
       WHERE id = ?`,
      [
        nextUsername,
        nextDisplayName,
        passwordHash,
        nextRole,
        nextIsActive ? 1 : 0,
        now,
        id,
      ]
    );
  } else {
    await db.run(
      `UPDATE users SET
        username = ?,
        display_name = ?,
        role = ?,
        is_active = ?,
        updated_at = ?
       WHERE id = ?`,
      [
        nextUsername,
        nextDisplayName,
        nextRole,
        nextIsActive ? 1 : 0,
        now,
        id,
      ]
    );
  }

  notifySalonChange("users");
  return (await getUserById(id))!;
}

export async function deleteUser(
  id: string,
  actingUsername?: string
): Promise<void> {
  const existing = await getUserById(id);
  if (!existing) {
    throw new Error("حساب المستخدم غير موجود.");
  }

  const normalizedActor = actingUsername?.trim().toLowerCase();
  if (normalizedActor && normalizedActor === existing.username) {
    throw new Error("لا يمكنك حذف حسابك الشخصي أثناء تسجيل الدخول.");
  }

  const db = await getDb();
  if (existing.role === "admin" && existing.is_active) {
    const otherAdmins = await countOtherActiveAdmins(db, id);
    if (otherAdmins === 0) {
      throw new Error("لا يمكن حذف آخر مدير نظام نشط.");
    }
  }

  await db.run("DELETE FROM users WHERE id = ?", [id]);
  notifySalonChange("users");
}
