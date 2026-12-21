import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ZodError } from "zod";
import {
  canReceptionAccess,
  checkLoginLockout,
  clearFailedLogin,
  clearSessionCookie,
  createSessionToken,
  getSessionUser,
  recordFailedLogin,
  setSessionCookie,
  verifyCredentials,
} from "./auth.ts";
import {
  buildOtpAuthUri,
  generateTotpSecret,
  verifyTotpCode,
} from "./totp.ts";
import { getDb } from "@/lib/db";
import { subscribeSalonChanges } from "@/lib/events/realtime";
import {
  checkAppointmentAvailability,
  computeEndTime,
  createAppointment,
  deleteAppointment,
  getAppointmentById,
  getDashboardStats,
  listAppointments,
  updateAppointment,
  updateAppointmentStatus,
} from "@/lib/db/repositories/appointments";
import {
  archiveClient,
  createClient,
  getClientById,
  getClientProfileStats,
  listClients,
  searchClients,
  updateClient,
} from "@/lib/db/repositories/clients";
import {
  createOffDay,
  deleteOffDay,
  findConflictingAppointmentsForOffDay,
  getOffDayById,
  listOffDays,
  OffDayConflictError,
  updateOffDay,
} from "@/lib/db/repositories/offDays";
import { getReportsSummary } from "@/lib/db/repositories/reports";
import {
  createService,
  deleteService,
  getServiceById,
  listServices,
  toggleServiceActive,
  updateService,
} from "@/lib/db/repositories/services";
import {
  createSqliteSnapshotBackup,
  exportFullBackupJson,
  getSalonSettings,
  updateSalonSettings,
} from "@/lib/db/repositories/settings";
import {
  createStaff,
  deleteStaff,
  getStaffById,
  getStaffProfileStats,
  listStaff,
  toggleStaffActive,
  updateStaff,
} from "@/lib/db/repositories/staff";
import {
  createStaffBreak,
  deleteStaffBreak,
  listStaffBreaks,
  listStaffSchedules,
  saveStaffSchedule,
} from "@/lib/db/repositories/staffSchedules";
import {
  createUser,
  deleteUser,
  getUserById,
  getUserByUsername,
  listUsers,
  updateUser,
} from "@/lib/db/repositories/users";
import type { AppointmentStatus } from "@/types/database";

const STATUS_AR: Record<AppointmentStatus, string> = {
  scheduled: "مجدول",
  completed: "مكتمل",
  cancelled: "ملغي",
  no_show: "عدم حضور",
};

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    Pragma: "no-cache",
    Expires: "0",
    "X-LiteSpeed-Cache-Control": "no-cache",
    Vary: "Cookie",
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function escapeXml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function getTodayInTimezone(timezone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(
    new Date()
  );
}

export async function handleApiRequest(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL
): Promise<boolean> {
  const pathname = url.pathname;
  const method = (req.method ?? "GET").toUpperCase();

  if (!pathname.startsWith("/api/")) {
    return false;
  }

  try {
    // 0. Authentication routes
    if (pathname === "/api/auth/login" && method === "POST") {
      const body = (await readJsonBody(req)) as {
        username?: string;
        password?: string;
        totpCode?: string;
      };
      const normalizedUsername = (body.username ?? "").trim().toLowerCase();
      const clientIp =
        (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ||
        req.socket.remoteAddress ||
        "local";
      const lockKey = `${normalizedUsername}:${clientIp}`;

      const lockout = checkLoginLockout(lockKey);
      if (lockout.locked) {
        const mins = Math.ceil(lockout.remainingSeconds / 60);
        sendJson(res, 429, {
          error: `تم حظر تسجيل الدخول مؤقتاً لكثرة المحاولات الخاطئة. يرجى المحاولة بعد ${mins} دقيقة.`,
        });
        return true;
      }

      const user = await verifyCredentials(
        body.username ?? "",
        body.password ?? ""
      );
      if (!user) {
        recordFailedLogin(lockKey);
        sendJson(res, 401, {
          error: "اسم المستخدم أو كلمة المرور غير صحيحة.",
        });
        return true;
      }

      if (user.role === "admin") {
        const db = await getDb();
        const row = await db.get<{
          admin_totp_enabled?: number;
          admin_totp_secret?: string | null;
        }>(
          "SELECT admin_totp_enabled, admin_totp_secret FROM salon_settings WHERE id = 1"
        );

        if (row?.admin_totp_enabled === 1 && row.admin_totp_secret) {
          if (!body.totpCode?.trim()) {
            sendJson(res, 200, { requires2fa: true });
            return true;
          }
          if (!verifyTotpCode(row.admin_totp_secret, body.totpCode)) {
            recordFailedLogin(lockKey);
            sendJson(res, 401, {
              error: "رمز التحقق الثنائي (2FA) غير صحيح.",
            });
            return true;
          }
        }
      }

      clearFailedLogin(lockKey);
      const token = createSessionToken(user);
      setSessionCookie(res, token);
      sendJson(res, 200, { user });
      return true;
    }

    if (pathname === "/api/auth/logout" && method === "POST") {
      clearSessionCookie(res);
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (pathname === "/api/auth/me" && method === "GET") {
      const tokenUser = getSessionUser(req);
      if (!tokenUser) {
        sendJson(res, 401, { error: "غير مصرح. يرجى تسجيل الدخول." });
        return true;
      }
      const dbUser = await getUserByUsername(tokenUser.username);
      if (!dbUser || !dbUser.is_active) {
        clearSessionCookie(res);
        sendJson(res, 401, { error: "غير مصرح. يرجى تسجيل الدخول." });
        return true;
      }
      sendJson(res, 200, {
        user: {
          username: dbUser.username,
          role: dbUser.role,
          displayName: dbUser.display_name,
        },
      });
      return true;
    }

    // Require authenticated session for all other /api/* routes
    const rawSessionUser = getSessionUser(req);
    if (!rawSessionUser) {
      sendJson(res, 401, { error: "يرجى تسجيل الدخول أولاً." });
      return true;
    }

    const dbSessionUser = await getUserByUsername(rawSessionUser.username);
    if (!dbSessionUser || !dbSessionUser.is_active) {
      clearSessionCookie(res);
      sendJson(res, 401, {
        error: "الحساب غير نشط أو غير موجود. يرجى تسجيل الدخول.",
      });
      return true;
    }

    const sessionUser = {
      username: dbSessionUser.username,
      role: dbSessionUser.role,
      displayName: dbSessionUser.display_name,
    };

    // Sliding 1-hour inactivity session renewal
    if (pathname !== "/api/events") {
      setSessionCookie(res, createSessionToken(sessionUser));
    }

    if (
      sessionUser.role === "reception" &&
      !canReceptionAccess(pathname, method)
    ) {
      sendJson(res, 403, {
        error: "ليس لديك صلاحية للقيام بهذا الإجراء.",
      });
      return true;
    }

    // 0b. Admin 2FA Management
    if (pathname === "/api/auth/2fa/status" && method === "GET") {
      const db = await getDb();
      const row = await db.get<{ admin_totp_enabled?: number }>(
        "SELECT admin_totp_enabled FROM salon_settings WHERE id = 1"
      );
      sendJson(res, 200, { enabled: row?.admin_totp_enabled === 1 });
      return true;
    }

    if (pathname === "/api/auth/2fa/setup" && method === "POST") {
      const secret = generateTotpSecret();
      const otpauthUri = buildOtpAuthUri(secret, "admin", "OLIVER BEAUTY LOUNGE");
      const db = await getDb();
      await db.run(
        "UPDATE salon_settings SET admin_totp_secret = ?, updated_at = ? WHERE id = 1",
        [secret, new Date().toISOString()]
      );
      sendJson(res, 200, { secret, otpauthUri });
      return true;
    }

    if (pathname === "/api/auth/2fa/enable" && method === "POST") {
      const body = (await readJsonBody(req)) as { code?: string };
      const db = await getDb();
      const row = await db.get<{ admin_totp_secret?: string | null }>(
        "SELECT admin_totp_secret FROM salon_settings WHERE id = 1"
      );
      if (!row?.admin_totp_secret) {
        sendJson(res, 400, { error: "يرجى إنشاء مفتاح التحقق أولاً." });
        return true;
      }
      if (!verifyTotpCode(row.admin_totp_secret, body.code ?? "")) {
        sendJson(res, 400, { error: "رمز التحقق غير صحيح." });
        return true;
      }
      await db.run(
        "UPDATE salon_settings SET admin_totp_enabled = 1, updated_at = ? WHERE id = 1",
        [new Date().toISOString()]
      );
      sendJson(res, 200, { enabled: true });
      return true;
    }

    if (pathname === "/api/auth/2fa/disable" && method === "POST") {
      const db = await getDb();
      await db.run(
        "UPDATE salon_settings SET admin_totp_enabled = 0, admin_totp_secret = NULL, updated_at = ? WHERE id = 1",
        [new Date().toISOString()]
      );
      sendJson(res, 200, { enabled: false });
      return true;
    }

    // 1. SSE Realtime Events
    if (pathname === "/api/events" && method === "GET") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      });
      res.write(
        `data: ${JSON.stringify({ entity: "connected", timestamp: new Date().toISOString() })}\n\n`
      );

      const unsubscribe = subscribeSalonChanges((event) => {
        try {
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        } catch {
          // Stream closed
        }
      });

      const heartbeat = setInterval(() => {
        try {
          res.write(": keep-alive\n\n");
        } catch {
          clearInterval(heartbeat);
        }
      }, 25000);

      req.on("close", () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
      return true;
    }

    // 2. Calendar Aggregated Endpoint
    if (pathname === "/api/calendar" && method === "GET") {
      const from = url.searchParams.get("from") ?? undefined;
      const to = url.searchParams.get("to") ?? undefined;
      const staffId = url.searchParams.get("staffId") || undefined;
      const search = url.searchParams.get("search") || undefined;

      const settings = await getSalonSettings();
      const today = getTodayInTimezone(settings.timezone);
      const birthdayDate = url.searchParams.get("birthdayDate") || today;
      const appointments = await listAppointments({
        fromDate: from,
        toDate: to,
        staffId,
        search,
      });
      const offDays = await listOffDays({ staffId, fromDate: from, toDate: to });
      const staff = await listStaff();
      const staffSchedules = await listStaffSchedules(staffId);
      const staffBreaks = await listStaffBreaks({
        staffId,
        fromDate: from,
        toDate: to,
      });

      const isAdmin = sessionUser.role === "admin";
      const stats = isAdmin ? await getDashboardStats(today) : null;

      let birthdaysToday: Array<{
        id: string;
        full_name: string;
        kind: "client" | "staff";
      }> = [];

      if (isAdmin) {
        const monthDay = birthdayDate.slice(5, 10);
        const clientBirthdays = (await listClients({ includeArchived: false }))
          .filter((c) => c.date_of_birth?.slice(5, 10) === monthDay)
          .map((c) => ({
            id: c.id,
            full_name: c.full_name,
            kind: "client" as const,
          }));
        const staffBirthdays = staff
          .filter(
            (s) => s.is_active && s.date_of_birth?.slice(5, 10) === monthDay
          )
          .map((s) => ({
            id: s.id,
            full_name: s.full_name,
            kind: "staff" as const,
          }));
        birthdaysToday = [...clientBirthdays, ...staffBirthdays];
      }

      sendJson(res, 200, {
        appointments,
        offDays,
        staff,
        staffSchedules,
        staffBreaks,
        settings,
        stats,
        today,
        birthdaysToday,
      });
      return true;
    }

    // 3. Clients Search
    if (pathname === "/api/clients/search" && method === "GET") {
      const q = url.searchParams.get("q") ?? "";
      const clients = await searchClients(q, 12);
      sendJson(res, 200, { clients });
      return true;
    }

    // 4. Clients List & Create
    if (pathname === "/api/clients") {
      if (method === "GET") {
        const q = url.searchParams.get("q") ?? "";
        const includeArchived =
          url.searchParams.get("includeArchived") === "true";
        const clients = await listClients({ query: q, includeArchived });
        sendJson(res, 200, { clients });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const client = await createClient(body as Parameters<typeof createClient>[0]);
        sendJson(res, 201, { client });
        return true;
      }
    }

    // 5. Client by ID
    const clientMatch = pathname.match(/^\/api\/clients\/([^/]+)$/);
    if (clientMatch) {
      const id = decodeURIComponent(clientMatch[1]);
      if (method === "GET") {
        const client = await getClientById(id);
        if (!client) {
          sendJson(res, 404, { error: "ملف العميل غير موجود." });
          return true;
        }
        const stats = await getClientProfileStats(id);
        const appointments = await listAppointments({ clientId: id });
        sendJson(res, 200, { client, stats, appointments });
        return true;
      }
      if (method === "PATCH") {
        const body = await readJsonBody(req);
        if (
          typeof body.is_archived === "boolean" &&
          Object.keys(body).length === 1
        ) {
          const client = await archiveClient(id, body.is_archived);
          sendJson(res, 200, { client });
          return true;
        }
        const client = await updateClient(
          id,
          body as Parameters<typeof updateClient>[1]
        );
        sendJson(res, 200, { client });
        return true;
      }
    }

    // 6. Appointments Availability
    if (pathname === "/api/appointments/availability" && method === "GET") {
      const staffId = url.searchParams.get("staffId") ?? "";
      const date = url.searchParams.get("date") ?? "";
      const startTime = url.searchParams.get("startTime") ?? "";
      const duration = Number(url.searchParams.get("duration") ?? "30");
      const excludeId = url.searchParams.get("excludeId") ?? undefined;

      if (!staffId || !date || !startTime) {
        sendJson(res, 200, { available: true, endTime: null });
        return true;
      }

      const endTime = computeEndTime(startTime, duration);
      const result = await checkAppointmentAvailability({
        staffId,
        date,
        startTime,
        endTime,
        excludeAppointmentId: excludeId,
      });
      sendJson(res, 200, { ...result, endTime });
      return true;
    }

    // 7. Appointments List & Create
    if (pathname === "/api/appointments") {
      if (method === "GET") {
        const fromDate = url.searchParams.get("from") ?? undefined;
        const toDate = url.searchParams.get("to") ?? undefined;
        const staffId = url.searchParams.get("staffId") ?? undefined;
        const appointments = await listAppointments({ fromDate, toDate, staffId });
        sendJson(res, 200, { appointments });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const appointment = await createAppointment(
          body as Parameters<typeof createAppointment>[0]
        );
        sendJson(res, 201, { appointment });
        return true;
      }
    }

    // 8. Appointment by ID
    const apptMatch = pathname.match(/^\/api\/appointments\/([^/]+)$/);
    if (apptMatch) {
      const id = decodeURIComponent(apptMatch[1]);
      if (method === "GET") {
        const appointment = await getAppointmentById(id);
        if (!appointment) {
          sendJson(res, 404, { error: "الموعد غير موجود." });
          return true;
        }
        sendJson(res, 200, { appointment });
        return true;
      }
      if (method === "PATCH") {
        const body = await readJsonBody(req);
        if (typeof body.statusOnly === "string") {
          const appointment = await updateAppointmentStatus(
            id,
            body.statusOnly as AppointmentStatus
          );
          sendJson(res, 200, { appointment });
          return true;
        }
        const appointment = await updateAppointment(
          id,
          body as Parameters<typeof updateAppointment>[1]
        );
        sendJson(res, 200, { appointment });
        return true;
      }
      if (method === "DELETE") {
        await deleteAppointment(id);
        sendJson(res, 200, { success: true });
        return true;
      }
    }

    // 9. Off Days List, Conflict Preview & Create
    if (pathname === "/api/off-days") {
      if (method === "GET") {
        const checkStaffId = url.searchParams.get("checkStaffId");
        const startDate = url.searchParams.get("startDate");
        const endDate = url.searchParams.get("endDate");
        if (checkStaffId && startDate && endDate) {
          const conflicts = await findConflictingAppointmentsForOffDay(
            checkStaffId,
            startDate,
            endDate
          );
          sendJson(res, 200, { conflicts });
          return true;
        }
        const offDays = await listOffDays();
        sendJson(res, 200, { offDays });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const offDay = await createOffDay(body as Parameters<typeof createOffDay>[0]);
        sendJson(res, 201, { offDay });
        return true;
      }
    }

    // 10. Off Day by ID
    const offDayMatch = pathname.match(/^\/api\/off-days\/([^/]+)$/);
    if (offDayMatch) {
      const id = decodeURIComponent(offDayMatch[1]);
      if (method === "GET") {
        const offDay = await getOffDayById(id);
        if (!offDay) {
          sendJson(res, 404, { error: "سجل الإجازة غير موجود." });
          return true;
        }
        sendJson(res, 200, { offDay });
        return true;
      }
      if (method === "PATCH") {
        const body = await readJsonBody(req);
        const offDay = await updateOffDay(
          id,
          body as Parameters<typeof updateOffDay>[1]
        );
        sendJson(res, 200, { offDay });
        return true;
      }
      if (method === "DELETE") {
        await deleteOffDay(id);
        sendJson(res, 200, { success: true });
        return true;
      }
    }

    // 11. Staff List & Create
    if (pathname === "/api/staff") {
      if (method === "GET") {
        sendJson(res, 200, { staff: await listStaff() });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const staff = await createStaff(body as Parameters<typeof createStaff>[0]);
        sendJson(res, 201, { staff });
        return true;
      }
    }

    // 12. Staff by ID
    const staffMatch = pathname.match(/^\/api\/staff\/([^/]+)$/);
    if (staffMatch) {
      const id = decodeURIComponent(staffMatch[1]);
      if (method === "GET") {
        const staff = await getStaffById(id);
        if (!staff) {
          sendJson(res, 404, { error: "ملف الموظف غير موجود." });
          return true;
        }
        const stats = await getStaffProfileStats(id);
        const appointments = await listAppointments({ staffId: id });
        const offDays = await listOffDays({ staffId: id });
        const schedules = await listStaffSchedules(id);
        const breaks = await listStaffBreaks({ staffId: id });
        sendJson(res, 200, {
          staff,
          stats,
          appointments,
          offDays,
          schedules,
          breaks,
        });
        return true;
      }
      if (method === "PATCH") {
        const body = await readJsonBody(req);
        if (
          typeof body.is_active === "boolean" &&
          Object.keys(body).length === 1
        ) {
          const staff = await toggleStaffActive(id, body.is_active);
          sendJson(res, 200, { staff });
          return true;
        }
        const staff = await updateStaff(id, body as Parameters<typeof updateStaff>[1]);
        sendJson(res, 200, { staff });
        return true;
      }
      if (method === "DELETE") {
        await deleteStaff(id);
        sendJson(res, 200, { success: true });
        return true;
      }
    }

    // 12b. Staff Working Schedule & Break Times
    const staffScheduleMatch = pathname.match(/^\/api\/staff\/([^/]+)\/schedule$/);
    if (staffScheduleMatch) {
      const id = decodeURIComponent(staffScheduleMatch[1]);
      if (method === "GET") {
        sendJson(res, 200, { schedules: await listStaffSchedules(id) });
        return true;
      }
      if (method === "PUT") {
        const body = await readJsonBody(req);
        const schedules = await saveStaffSchedule(
          id,
          (body.days ?? []) as Parameters<typeof saveStaffSchedule>[1]
        );
        sendJson(res, 200, { schedules });
        return true;
      }
    }

    const staffBreaksMatch = pathname.match(/^\/api\/staff\/([^/]+)\/breaks$/);
    if (staffBreaksMatch) {
      const id = decodeURIComponent(staffBreaksMatch[1]);
      if (method === "GET") {
        sendJson(res, 200, { breaks: await listStaffBreaks({ staffId: id }) });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const staffBreak = await createStaffBreak({
          ...(body as Omit<Parameters<typeof createStaffBreak>[0], "staff_id">),
          staff_id: id,
        });
        sendJson(res, 201, { staffBreak });
        return true;
      }
    }

    const staffBreakItemMatch = pathname.match(/^\/api\/staff-breaks\/([^/]+)$/);
    if (staffBreakItemMatch) {
      const breakId = decodeURIComponent(staffBreakItemMatch[1]);
      if (method === "DELETE") {
        await deleteStaffBreak(breakId);
        sendJson(res, 200, { success: true });
        return true;
      }
    }

    // 13. Services List & Create
    if (pathname === "/api/services") {
      if (method === "GET") {
        const q = url.searchParams.get("q") ?? undefined;
        const activeOnly = url.searchParams.get("activeOnly") === "true";
        sendJson(res, 200, { services: await listServices({ query: q, activeOnly }) });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const service = await createService(
          body as Parameters<typeof createService>[0]
        );
        sendJson(res, 201, { service });
        return true;
      }
    }

    // 14. Service by ID
    const serviceMatch = pathname.match(/^\/api\/services\/([^/]+)$/);
    if (serviceMatch) {
      const id = decodeURIComponent(serviceMatch[1]);
      if (method === "GET") {
        const service = await getServiceById(id);
        if (!service) {
          sendJson(res, 404, { error: "الخدمة غير موجودة." });
          return true;
        }
        sendJson(res, 200, { service });
        return true;
      }
      if (method === "PATCH") {
        const body = await readJsonBody(req);
        if (
          typeof body.is_active === "boolean" &&
          Object.keys(body).length === 1
        ) {
          const service = await toggleServiceActive(id, body.is_active);
          sendJson(res, 200, { service });
          return true;
        }
        const service = await updateService(
          id,
          body as Parameters<typeof updateService>[1]
        );
        sendJson(res, 200, { service });
        return true;
      }
      if (method === "DELETE") {
        await deleteService(id);
        sendJson(res, 200, { success: true });
        return true;
      }
    }

    // 15. Reports Summary
    if (pathname === "/api/reports" && method === "GET") {
      const settings = await getSalonSettings();
      const today = getTodayInTimezone(settings.timezone);
      const fromDate = url.searchParams.get("from") || today;
      const toDate = url.searchParams.get("to") || today;
      const staffId = url.searchParams.get("staffId") || undefined;

      const summary = await getReportsSummary({ fromDate, toDate, staffId });
      const appointments = await listAppointments({ fromDate, toDate, staffId });
      sendJson(res, 200, { summary, appointments, fromDate, toDate });
      return true;
    }

    // 16. Reports Export (CSV / Excel)
    if (pathname === "/api/reports/export" && method === "GET") {
      const settings = await getSalonSettings();
      const today = getTodayInTimezone(settings.timezone);
      const fromDate = url.searchParams.get("from") || today;
      const toDate = url.searchParams.get("to") || today;
      const staffId = url.searchParams.get("staffId") || undefined;
      const format =
        url.searchParams.get("format") === "excel" ? "excel" : "csv";

      const appointments = await listAppointments({ fromDate, toDate, staffId });
      const headers = [
        "التاريخ",
        "من",
        "إلى",
        "العميل",
        "رقم الجوال",
        "الموظف",
        "الخدمات",
        `السعر الإجمالي (${settings.currency_symbol})`,
        `الخصم (${settings.currency_symbol})`,
        `السعر النهائي (${settings.currency_symbol})`,
        "الحالة",
        "ملاحظات",
      ];

      const rows = appointments.map((a) => [
        a.appointment_date,
        a.start_time,
        a.end_time,
        a.client?.full_name ?? "",
        a.client?.mobile_number ?? "",
        a.staff?.full_name ?? "",
        a.services.map((s) => s.service_name_snapshot).join(" + "),
        a.total_price,
        a.discount,
        a.status === "cancelled" ? 0 : a.final_price,
        STATUS_AR[a.status],
        a.notes ?? "",
      ]);

      if (format === "excel") {
        const xmlRows = [headers, ...rows]
          .map(
            (cols, rowIdx) =>
              `<Row>${cols
                .map((cell) => {
                  const isNum =
                    rowIdx > 0 &&
                    typeof cell === "number" &&
                    Number.isFinite(cell);
                  return `<Cell><Data ss:Type="${isNum ? "Number" : "String"}">${escapeXml(cell)}</Data></Cell>`;
                })
                .join("")}</Row>`
          )
          .join("");

        const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="تقرير المواعيد" ss:RightToLeft="1">
  <Table>${xmlRows}</Table>
 </Worksheet>
</Workbook>`;

        res.writeHead(200, {
          "Content-Type": "application/vnd.ms-excel; charset=utf-8",
          "Content-Disposition": `attachment; filename="oliver-report-${fromDate}-to-${toDate}.xls"`,
        });
        res.end(workbookXml);
        return true;
      }

      const csvLines = [
        headers.map(escapeCsvCell).join(","),
        ...rows.map((r) => r.map(escapeCsvCell).join(",")),
      ].join("\r\n");

      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="oliver-report-${fromDate}-to-${toDate}.csv"`,
      });
      res.end(`\uFEFF${csvLines}`);
      return true;
    }

    // 17. Settings
    if (pathname === "/api/settings") {
      if (method === "GET") {
        sendJson(res, 200, { settings: await getSalonSettings() });
        return true;
      }
      if (method === "PATCH") {
        const body = await readJsonBody(req);
        const settings = await updateSalonSettings(
          body as Parameters<typeof updateSalonSettings>[0]
        );
        sendJson(res, 200, { settings });
        return true;
      }
    }

    // 18. Settings Backup (JSON & SQLite)
    if (pathname === "/api/settings/backup" && method === "GET") {
      const type =
        url.searchParams.get("type") === "sqlite" ? "sqlite" : "json";
      const dateStamp = new Date().toISOString().slice(0, 10);

      if (type === "sqlite") {
        const tmpFile = path.join(
          os.tmpdir(),
          `oliver-backup-${Date.now()}.db`
        );
        try {
          await createSqliteSnapshotBackup(tmpFile);
          const buffer = fs.readFileSync(tmpFile);
          res.writeHead(200, {
            "Content-Type": "application/x-sqlite3",
            "Content-Disposition": `attachment; filename="oliver-beauty-lounge-${dateStamp}.db"`,
          });
          res.end(buffer);
          return true;
        } finally {
          fs.rmSync(tmpFile, { force: true });
        }
      }

      const backup = await exportFullBackupJson();
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="oliver-backup-${dateStamp}.json"`,
      });
      res.end(JSON.stringify(backup, null, 2));
      return true;
    }

    // 19. Users Management (Admin only via canReceptionAccess)
    if (pathname === "/api/users") {
      if (method === "GET") {
        sendJson(res, 200, { users: await listUsers() });
        return true;
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const user = await createUser(body as Parameters<typeof createUser>[0]);
        sendJson(res, 201, { user });
        return true;
      }
    }

    const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
    if (userMatch) {
      const id = decodeURIComponent(userMatch[1]);
      if (method === "GET") {
        const user = await getUserById(id);
        if (!user) {
          sendJson(res, 404, { error: "حساب المستخدم غير موجود." });
          return true;
        }
        sendJson(res, 200, { user });
        return true;
      }
      if (method === "PATCH") {
        const body = await readJsonBody(req);
        const user = await updateUser(
          id,
          body as Parameters<typeof updateUser>[1],
          sessionUser.username
        );
        if (id === dbSessionUser.id) {
          setSessionCookie(
            res,
            createSessionToken({
              username: user.username,
              role: user.role,
              displayName: user.display_name,
            })
          );
        }
        sendJson(res, 200, { user });
        return true;
      }
      if (method === "DELETE") {
        await deleteUser(id, sessionUser.username);
        sendJson(res, 200, { success: true });
        return true;
      }
    }

    sendJson(res, 404, { error: "المسار غير موجود." });
    return true;
  } catch (error) {
    if (error instanceof OffDayConflictError) {
      sendJson(res, 409, { error: error.message, conflicts: error.conflicts });
      return true;
    }
    if (error instanceof ZodError) {
      sendJson(res, 400, {
        error: error.issues[0]?.message ?? "البيانات المدخلة غير صالحة.",
      });
      return true;
    }
    const message =
      error instanceof Error ? error.message : "حدث خطأ داخلي في الخادم.";
    sendJson(res, 400, { error: message });
    return true;
  }
}
