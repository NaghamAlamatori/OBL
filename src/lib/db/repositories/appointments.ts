import crypto from "node:crypto";
import { z } from "zod";
import { getDb, withTransaction } from "@/lib/db";
import { getDayOfWeekFromIsoDate } from "@/lib/db/repositories/staffSchedules";
import { notifySalonChange } from "@/lib/events/realtime";
import type {
  AppointmentService,
  AppointmentStatus,
  AppointmentWithRelations,
  HairLength,
} from "@/types/database";

const appointmentServiceInputSchema = z.object({
  service_id: z.string().uuid().nullable().optional(),
  service_name_snapshot: z.string().trim().min(1),
  price_snapshot: z.coerce.number().min(0),
  duration_snapshot: z.coerce.number().int().min(5),
});

const appointmentSchema = z.object({
  client_id: z.string().uuid("يرجى اختيار العميل."),
  staff_id: z.string().uuid("يرجى اختيار الموظف."),
  appointment_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "تاريخ الموعد غير صالح."),
  start_time: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "وقت البداية غير صالح (HH:MM)."),
  services: z
    .array(appointmentServiceInputSchema)
    .min(1, "يرجى اختيار خدمة واحدة على الأقل."),
  total_price: z.coerce.number().min(0).optional(),
  discount: z.coerce.number().min(0).default(0),
  notes: z.string().trim().optional().nullable(),
  future_plan: z.string().trim().optional().nullable(),
  hair_length: z
    .enum(["short", "medium", "long", "very_long"])
    .nullable()
    .optional(),
  status: z
    .enum(["scheduled", "completed", "cancelled", "no_show"])
    .default("scheduled"),
});

export type AppointmentInput = z.input<typeof appointmentSchema>;

export function computeEndTime(
  startTime: string,
  totalDurationMinutes: number
): string {
  const [hoursStr, minutesStr] = startTime.split(":");
  const startMinutes = Number(hoursStr) * 60 + Number(minutesStr);
  const endMinutes = startMinutes + Math.max(5, totalDurationMinutes);
  if (endMinutes > 23 * 60 + 59) {
    throw new Error("مدة الخدمات تتجاوز نهاية اليوم (٢٣:٥٩).");
  }
  const endHours = Math.floor(endMinutes / 60);
  const endMins = endMinutes % 60;
  return `${String(endHours).padStart(2, "0")}:${String(endMins).padStart(2, "0")}`;
}

export interface AvailabilityResult {
  available: boolean;
  reason?: "off_day" | "outside_schedule" | "break_time" | "time_overlap";
  message?: string;
  conflictingAppointment?: {
    id: string;
    start_time: string;
    end_time: string;
    client_name: string;
  };
  conflictingOffDay?: {
    id: string;
    start_date: string;
    end_date: string;
    notes: string | null;
  };
}

export async function checkAppointmentAvailability(params: {
  staffId: string;
  date: string;
  startTime: string;
  endTime: string;
  excludeAppointmentId?: string;
}): Promise<AvailabilityResult> {
  const db = await getDb();

  const offDay = await db.get<{
    id: string;
    start_date: string;
    end_date: string;
    notes: string | null;
  }>(
    `SELECT id, start_date, end_date, notes
     FROM staff_off_days
     WHERE staff_id = ? AND ? BETWEEN start_date AND end_date
     LIMIT 1`,
    [params.staffId, params.date]
  );

  if (offDay) {
    return {
      available: false,
      reason: "off_day",
      message: `الموظف في يوم عطلة بتاريخ ${params.date} (من ${offDay.start_date} إلى ${offDay.end_date}).`,
      conflictingOffDay: offDay,
    };
  }

  const dayOfWeek = getDayOfWeekFromIsoDate(params.date);
  const schedule = await db.get<{
    is_working: number;
    start_time: string;
    end_time: string;
    break_start_time: string | null;
    break_end_time: string | null;
  }>(
    `SELECT is_working, start_time, end_time, break_start_time, break_end_time
     FROM staff_schedules
     WHERE staff_id = ? AND day_of_week = ?
     LIMIT 1`,
    [params.staffId, dayOfWeek]
  );

  if (schedule) {
    if (!schedule.is_working) {
      return {
        available: false,
        reason: "outside_schedule",
        message: "الموظف لا يعمل في هذا اليوم حسب جدول العمل الأسبوعي.",
      };
    }

    if (
      params.startTime < schedule.start_time ||
      params.endTime > schedule.end_time
    ) {
      return {
        available: false,
        reason: "outside_schedule",
        message: `وقت الموعد خارج ساعات عمل الموظف (${schedule.start_time} - ${schedule.end_time}).`,
      };
    }

    if (
      schedule.break_start_time &&
      schedule.break_end_time &&
      params.startTime < schedule.break_end_time &&
      params.endTime > schedule.break_start_time
    ) {
      return {
        available: false,
        reason: "break_time",
        message: `الوقت المختار يتعارض مع فترة استراحة الموظف (${schedule.break_start_time} - ${schedule.break_end_time}).`,
      };
    }
  }

  const staffBreak = await db.get<{
    start_time: string;
    end_time: string;
    notes: string | null;
  }>(
    `SELECT start_time, end_time, notes
     FROM staff_breaks
     WHERE staff_id = ?
       AND break_date = ?
       AND start_time < ?
       AND end_time > ?
     LIMIT 1`,
    [params.staffId, params.date, params.endTime, params.startTime]
  );

  if (staffBreak) {
    return {
      available: false,
      reason: "break_time",
      message: `الوقت المختار يتعارض مع استراحة مسجلة للموظف (${staffBreak.start_time} - ${staffBreak.end_time}).`,
    };
  }

  const overlap = await db.get<{
    id: string;
    start_time: string;
    end_time: string;
    client_name: string;
  }>(
    `SELECT a.id, a.start_time, a.end_time, c.full_name AS client_name
     FROM appointments a
     JOIN clients c ON c.id = a.client_id
     WHERE a.staff_id = ?
       AND a.appointment_date = ?
       AND a.status = 'scheduled'
       AND a.id <> ?
       AND a.start_time < ?
       AND a.end_time > ?
     LIMIT 1`,
    [
      params.staffId,
      params.date,
      params.excludeAppointmentId ?? "",
      params.endTime,
      params.startTime,
    ]
  );

  if (overlap) {
    return {
      available: false,
      reason: "time_overlap",
      message: `يوجد تعارض مع موعد آخر للعميل "${overlap.client_name}" من ${overlap.start_time} إلى ${overlap.end_time}.`,
      conflictingAppointment: overlap,
    };
  }

  return { available: true };
}

interface RawAppointmentJoinRow extends Record<string, unknown> {
  id: string;
  client_id: string;
  staff_id: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  total_price: number;
  discount: number;
  final_price: number;
  notes: string | null;
  future_plan: string | null;
  hair_length: HairLength | null;
  status: AppointmentStatus;
  created_at: string;
  updated_at: string;
  client_full_name: string;
  client_mobile_number: string;
  client_email: string | null;
  client_date_of_birth: string | null;
  client_notes: string | null;
  staff_full_name: string;
  staff_calendar_color: string;
  staff_is_active: number;
}

interface RawAppointmentServiceRow extends Record<string, unknown> {
  id: string;
  appointment_id: string;
  service_id: string | null;
  service_name_snapshot: string;
  price_snapshot: number;
  duration_snapshot: number;
  created_at: string;
}

async function hydrateAppointments(
  rows: RawAppointmentJoinRow[]
): Promise<AppointmentWithRelations[]> {
  if (rows.length === 0) return [];
  const db = await getDb();
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => "?").join(",");

  const svcRows = await db.all<RawAppointmentServiceRow>(
    `SELECT * FROM appointment_services
     WHERE appointment_id IN (${placeholders})
     ORDER BY created_at ASC`,
    ids
  );

  const servicesByAppt = new Map<string, AppointmentService[]>();
  for (const s of svcRows) {
    const list = servicesByAppt.get(s.appointment_id) ?? [];
    list.push({
      id: s.id,
      appointment_id: s.appointment_id,
      service_id: s.service_id ?? null,
      service_name_snapshot: s.service_name_snapshot,
      price_snapshot: Number(s.price_snapshot),
      duration_snapshot: Number(s.duration_snapshot),
      created_at: s.created_at,
    });
    servicesByAppt.set(s.appointment_id, list);
  }

  return rows.map((row) => ({
    id: row.id,
    client_id: row.client_id,
    staff_id: row.staff_id,
    appointment_date: row.appointment_date,
    start_time: row.start_time,
    end_time: row.end_time,
    total_price: Number(row.total_price),
    discount: Number(row.discount),
    final_price: Number(row.final_price),
    notes: row.notes ?? null,
    future_plan: row.future_plan ?? null,
    hair_length: row.hair_length ?? null,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    client: {
      id: row.client_id,
      full_name: row.client_full_name,
      mobile_number: row.client_mobile_number,
      email: row.client_email ?? null,
      date_of_birth: row.client_date_of_birth ?? null,
      notes: row.client_notes ?? null,
    },
    staff: {
      id: row.staff_id,
      full_name: row.staff_full_name,
      calendar_color: row.staff_calendar_color,
      is_active: Boolean(row.staff_is_active),
    },
    services: servicesByAppt.get(row.id) ?? [],
  }));
}

export async function listAppointments(options?: {
  fromDate?: string;
  toDate?: string;
  staffId?: string;
  clientId?: string;
  status?: AppointmentStatus;
  search?: string;
}): Promise<AppointmentWithRelations[]> {
  const db = await getDb();
  const conditions: string[] = [];
  const params: string[] = [];

  if (options?.fromDate) {
    conditions.push("a.appointment_date >= ?");
    params.push(options.fromDate);
  }
  if (options?.toDate) {
    conditions.push("a.appointment_date <= ?");
    params.push(options.toDate);
  }
  if (options?.staffId) {
    conditions.push("a.staff_id = ?");
    params.push(options.staffId);
  }
  if (options?.clientId) {
    conditions.push("a.client_id = ?");
    params.push(options.clientId);
  }
  if (options?.status) {
    conditions.push("a.status = ?");
    params.push(options.status);
  }
  if (options?.search?.trim()) {
    const pattern = `%${options.search.trim()}%`;
    conditions.push(
      "(c.full_name LIKE ? OR c.mobile_number LIKE ? OR s.full_name LIKE ?)"
    );
    params.push(pattern, pattern, pattern);
  }

  const whereClause =
    conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const rows = await db.all<RawAppointmentJoinRow>(
    `SELECT
      a.*,
      c.full_name AS client_full_name,
      c.mobile_number AS client_mobile_number,
      c.email AS client_email,
      c.date_of_birth AS client_date_of_birth,
      c.notes AS client_notes,
      s.full_name AS staff_full_name,
      s.calendar_color AS staff_calendar_color,
      s.is_active AS staff_is_active
    FROM appointments a
    JOIN clients c ON c.id = a.client_id
    JOIN staff s ON s.id = a.staff_id
    ${whereClause}
    ORDER BY a.appointment_date ASC, a.start_time ASC`,
    params
  );

  return hydrateAppointments(rows);
}

export async function getAppointmentById(
  id: string
): Promise<AppointmentWithRelations | null> {
  const db = await getDb();
  const rows = await db.all<RawAppointmentJoinRow>(
    `SELECT
      a.*,
      c.full_name AS client_full_name,
      c.mobile_number AS client_mobile_number,
      c.email AS client_email,
      c.date_of_birth AS client_date_of_birth,
      c.notes AS client_notes,
      s.full_name AS staff_full_name,
      s.calendar_color AS staff_calendar_color,
      s.is_active AS staff_is_active
    FROM appointments a
    JOIN clients c ON c.id = a.client_id
    JOIN staff s ON s.id = a.staff_id
    WHERE a.id = ?`,
    [id]
  );
  const hydrated = await hydrateAppointments(rows);
  return hydrated[0] ?? null;
}

export async function createAppointment(
  input: AppointmentInput
): Promise<AppointmentWithRelations> {
  const parsed = appointmentSchema.parse(input);

  const totalDuration = parsed.services.reduce(
    (sum, s) => sum + Number(s.duration_snapshot),
    0
  );
  const endTime = computeEndTime(parsed.start_time, totalDuration);

  const calculatedTotal = parsed.services.reduce(
    (sum, s) => sum + Number(s.price_snapshot),
    0
  );
  const totalPrice =
    parsed.total_price !== undefined
      ? Number(parsed.total_price)
      : calculatedTotal;
  const discount = Number(parsed.discount ?? 0);
  if (discount > totalPrice) {
    throw new Error("قيمة الخصم لا يمكن أن تتجاوز السعر الإجمالي.");
  }
  const finalPrice = Math.max(0, totalPrice - discount);

  if (parsed.status === "scheduled") {
    const availability = await checkAppointmentAvailability({
      staffId: parsed.staff_id,
      date: parsed.appointment_date,
      startTime: parsed.start_time,
      endTime,
    });
    if (!availability.available) {
      throw new Error(availability.message ?? "يوجد تعارض في وقت الموعد.");
    }
  }

  const appointmentId = crypto.randomUUID();
  const now = new Date().toISOString();

  await withTransaction(async (db) => {
    const staffRow = await db.get<{ is_active: number }>(
      "SELECT is_active FROM staff WHERE id = ?",
      [parsed.staff_id]
    );
    if (!staffRow) {
      throw new Error("الموظف المختار غير موجود.");
    }
    if (!staffRow.is_active) {
      throw new Error("لا يمكن حجز موعد جديد لموظف غير نشط.");
    }

    await db.run(
      `INSERT INTO appointments (
        id, client_id, staff_id, appointment_date, start_time, end_time,
        total_price, discount, final_price, notes, future_plan, hair_length,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        appointmentId,
        parsed.client_id,
        parsed.staff_id,
        parsed.appointment_date,
        parsed.start_time,
        endTime,
        totalPrice,
        discount,
        finalPrice,
        parsed.notes || null,
        parsed.future_plan || null,
        parsed.hair_length ?? null,
        parsed.status,
        now,
        now,
      ]
    );

    for (const svc of parsed.services) {
      await db.run(
        `INSERT INTO appointment_services (
          id, appointment_id, service_id, service_name_snapshot,
          price_snapshot, duration_snapshot, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          appointmentId,
          svc.service_id ?? null,
          svc.service_name_snapshot,
          svc.price_snapshot,
          svc.duration_snapshot,
          now,
        ]
      );
    }
  });

  notifySalonChange("appointments");
  return (await getAppointmentById(appointmentId))!;
}

export async function updateAppointment(
  id: string,
  input: AppointmentInput
): Promise<AppointmentWithRelations> {
  const existing = await getAppointmentById(id);
  if (!existing) {
    throw new Error("الموعد غير موجود.");
  }

  const parsed = appointmentSchema.parse(input);
  const totalDuration = parsed.services.reduce(
    (sum, s) => sum + Number(s.duration_snapshot),
    0
  );
  const endTime = computeEndTime(parsed.start_time, totalDuration);

  const calculatedTotal = parsed.services.reduce(
    (sum, s) => sum + Number(s.price_snapshot),
    0
  );
  const totalPrice =
    parsed.total_price !== undefined
      ? Number(parsed.total_price)
      : calculatedTotal;
  const discount = Number(parsed.discount ?? 0);
  if (discount > totalPrice) {
    throw new Error("قيمة الخصم لا يمكن أن تتجاوز السعر الإجمالي.");
  }
  const finalPrice = Math.max(0, totalPrice - discount);

  if (parsed.status === "scheduled") {
    const availability = await checkAppointmentAvailability({
      staffId: parsed.staff_id,
      date: parsed.appointment_date,
      startTime: parsed.start_time,
      endTime,
      excludeAppointmentId: id,
    });
    if (!availability.available) {
      throw new Error(availability.message ?? "يوجد تعارض في وقت الموعد.");
    }
  }

  const now = new Date().toISOString();

  await withTransaction(async (db) => {
    await db.run(
      `UPDATE appointments SET
        client_id = ?,
        staff_id = ?,
        appointment_date = ?,
        start_time = ?,
        end_time = ?,
        total_price = ?,
        discount = ?,
        final_price = ?,
        notes = ?,
        future_plan = ?,
        hair_length = ?,
        status = ?,
        updated_at = ?
      WHERE id = ?`,
      [
        parsed.client_id,
        parsed.staff_id,
        parsed.appointment_date,
        parsed.start_time,
        endTime,
        totalPrice,
        discount,
        finalPrice,
        parsed.notes || null,
        parsed.future_plan || null,
        parsed.hair_length ?? null,
        parsed.status,
        now,
        id,
      ]
    );

    await db.run("DELETE FROM appointment_services WHERE appointment_id = ?", [
      id,
    ]);

    for (const svc of parsed.services) {
      await db.run(
        `INSERT INTO appointment_services (
          id, appointment_id, service_id, service_name_snapshot,
          price_snapshot, duration_snapshot, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          id,
          svc.service_id ?? null,
          svc.service_name_snapshot,
          svc.price_snapshot,
          svc.duration_snapshot,
          now,
        ]
      );
    }
  });

  notifySalonChange("appointments");
  return (await getAppointmentById(id))!;
}

export async function updateAppointmentStatus(
  id: string,
  status: AppointmentStatus
): Promise<AppointmentWithRelations> {
  const existing = await getAppointmentById(id);
  if (!existing) {
    throw new Error("الموعد غير موجود.");
  }

  if (status === "scheduled" && existing.status !== "scheduled") {
    const availability = await checkAppointmentAvailability({
      staffId: existing.staff_id,
      date: existing.appointment_date,
      startTime: existing.start_time,
      endTime: existing.end_time,
      excludeAppointmentId: id,
    });
    if (!availability.available) {
      throw new Error(
        availability.message ?? "لا يمكن إعادة جدولة الموعد لوجود تعارض."
      );
    }
  }

  const db = await getDb();
  const now = new Date().toISOString();
  await db.run("UPDATE appointments SET status = ?, updated_at = ? WHERE id = ?", [
    status,
    now,
    id,
  ]);

  notifySalonChange("appointments");
  return (await getAppointmentById(id))!;
}

export async function deleteAppointment(id: string): Promise<void> {
  const db = await getDb();
  const res = await db.run("DELETE FROM appointments WHERE id = ?", [id]);
  if (res.changes === 0) {
    throw new Error("الموعد غير موجود.");
  }
  notifySalonChange("appointments");
}

export async function getDashboardStats(todayDate: string) {
  const db = await getDb();

  const todayRow = await db.get<{
    today_count: number;
    expected_revenue: number;
  }>(
    `SELECT
      COUNT(*) AS today_count,
      COALESCE(SUM(CASE WHEN status IN ('scheduled', 'completed') THEN final_price ELSE 0 END), 0) AS expected_revenue
    FROM appointments
    WHERE appointment_date = ? AND status <> 'cancelled'`,
    [todayDate]
  );

  const weekStartDate = (() => {
    const d = new Date(`${todayDate}T00:00:00`);
    d.setDate(d.getDate() - 6);
    return d.toISOString().slice(0, 10);
  })();

  const newClientsRow = await db.get<{ count: number }>(
    "SELECT COUNT(*) AS count FROM clients WHERE SUBSTR(created_at, 1, 10) >= ? AND is_archived = 0",
    [weekStartDate]
  );

  const offTodayRow = await db.get<{ count: number }>(
    "SELECT COUNT(DISTINCT staff_id) AS count FROM staff_off_days WHERE ? BETWEEN start_date AND end_date",
    [todayDate]
  );

  return {
    todayAppointmentsCount: Number(todayRow?.today_count ?? 0),
    newClientsThisWeek: Number(newClientsRow?.count ?? 0),
    expectedTodayRevenue: Number(todayRow?.expected_revenue ?? 0),
    staffOffTodayCount: Number(offTodayRow?.count ?? 0),
  };
}
