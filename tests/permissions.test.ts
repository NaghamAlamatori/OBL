import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "oliver-perm-test-"));
process.env.SQLITE_DB_PATH = path.join(tempDir, "perm.db");
process.env.OLIVER_SKIP_AUTO_SEED = "1";

import { resetDbForTesting } from "@/lib/db";
import { canReceptionAccess, createSessionToken } from "../server/auth.ts";
import { handleApiRequest } from "../server/api.ts";

let server: http.Server;
let baseUrl: string;

test.before(async () => {
  server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const handled = await handleApiRequest(req, res, url);
    if (!handled) {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await resetDbForTesting();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test("canReceptionAccess allows viewing/adding clients but blocks editing/deleting", () => {
  assert.equal(canReceptionAccess("/api/clients", "GET"), true);
  assert.equal(canReceptionAccess("/api/clients", "POST"), true);
  assert.equal(canReceptionAccess("/api/clients/search", "GET"), true);
  assert.equal(canReceptionAccess("/api/clients/abc-123", "GET"), true);

  assert.equal(canReceptionAccess("/api/clients/abc-123", "PATCH"), false);
  assert.equal(canReceptionAccess("/api/clients/abc-123", "PUT"), false);
  assert.equal(canReceptionAccess("/api/clients/abc-123", "DELETE"), false);
  assert.equal(canReceptionAccess("/api/clients", "PATCH"), false);
  assert.equal(canReceptionAccess("/api/clients", "DELETE"), false);
});

test("HTTP API: reception can add/view clients but gets 403 on edit/archive/delete; admin can edit", async () => {
  const receptionToken = createSessionToken({
    username: "reception",
    role: "reception",
    displayName: "الاستقبال",
  });
  const adminToken = createSessionToken({
    username: "admin",
    role: "admin",
    displayName: "مدير النظام",
  });

  const receptionCookie = `oliver_session=${encodeURIComponent(receptionToken)}`;
  const adminCookie = `oliver_session=${encodeURIComponent(adminToken)}`;

  // 1. Reception can add a new client
  const createRes = await fetch(`${baseUrl}/api/clients`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: receptionCookie,
    },
    body: JSON.stringify({
      full_name: "نورة خالد",
      mobile_number: "0551122334",
      email: "noura@example.com",
      date_of_birth: "1997-06-15",
    }),
  });
  assert.equal(createRes.status, 201);
  const { client } = await createRes.json();

  // 2. Reception can view clients list & profile
  const listRes = await fetch(`${baseUrl}/api/clients`, {
    headers: { Cookie: receptionCookie },
  });
  assert.equal(listRes.status, 200);

  const getRes = await fetch(`${baseUrl}/api/clients/${client.id}`, {
    headers: { Cookie: receptionCookie },
  });
  assert.equal(getRes.status, 200);

  // 3. Reception CANNOT edit existing client
  const editRes = await fetch(`${baseUrl}/api/clients/${client.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: receptionCookie,
    },
    body: JSON.stringify({ full_name: "اسم معدل" }),
  });
  assert.equal(editRes.status, 403);

  // 4. Reception CANNOT archive/delete existing client
  const archiveRes = await fetch(`${baseUrl}/api/clients/${client.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: receptionCookie,
    },
    body: JSON.stringify({ is_archived: true }),
  });
  assert.equal(archiveRes.status, 403);

  const deleteRes = await fetch(`${baseUrl}/api/clients/${client.id}`, {
    method: "DELETE",
    headers: { Cookie: receptionCookie },
  });
  assert.equal(deleteRes.status, 403);

  // 5. Admin CAN edit and archive the client
  const adminEditRes = await fetch(`${baseUrl}/api/clients/${client.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ full_name: "نورة خالد المعدلة" }),
  });
  assert.equal(adminEditRes.status, 200);
});

test("HTTP API: admin can manage users (list, create, edit, change password, deactivate, delete) and reception is blocked", async () => {
  const receptionToken = createSessionToken({
    username: "reception",
    role: "reception",
    displayName: "الاستقبال",
  });
  const adminToken = createSessionToken({
    username: "admin",
    role: "admin",
    displayName: "مدير النظام",
  });

  const receptionCookie = `oliver_session=${encodeURIComponent(receptionToken)}`;
  const adminCookie = `oliver_session=${encodeURIComponent(adminToken)}`;

  // 1. Reception cannot access /api/users
  const recListRes = await fetch(`${baseUrl}/api/users`, {
    headers: { Cookie: receptionCookie },
  });
  assert.equal(recListRes.status, 403);

  const recCreateRes = await fetch(`${baseUrl}/api/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: receptionCookie,
    },
    body: JSON.stringify({
      username: "rec_blocked",
      display_name: "محظور",
      password: "password123",
      role: "reception",
    }),
  });
  assert.equal(recCreateRes.status, 403);

  // 2. Admin can list users and password_hash is never exposed
  const listRes = await fetch(`${baseUrl}/api/users`, {
    headers: { Cookie: adminCookie },
  });
  assert.equal(listRes.status, 200);
  const { users: initialUsers } = await listRes.json();
  assert.ok(initialUsers.length >= 2);
  assert.equal("password_hash" in initialUsers[0], false);

  // 3. Admin creates a new reception user
  const createRes = await fetch(`${baseUrl}/api/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      username: "evening_rec",
      display_name: "استقبال مسائي",
      password: "secret123",
      role: "reception",
    }),
  });
  assert.equal(createRes.status, 201);
  const { user: createdUser } = await createRes.json();
  assert.equal(createdUser.username, "evening_rec");
  assert.equal("password_hash" in createdUser, false);

  // 4. Duplicate username fails with 400
  const dupRes = await fetch(`${baseUrl}/api/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({
      username: "evening_rec",
      display_name: "مكرر",
      password: "secret123",
      role: "reception",
    }),
  });
  assert.equal(dupRes.status, 400);

  // 5. Newly created user can log in
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "evening_rec", password: "secret123" }),
  });
  assert.equal(loginRes.status, 200);

  // 6. Admin changes user's password -> old fails, new succeeds
  const pwRes = await fetch(`${baseUrl}/api/users/${createdUser.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ password: "newpassword99" }),
  });
  assert.equal(pwRes.status, 200);

  const oldPwLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "evening_rec", password: "secret123" }),
  });
  assert.equal(oldPwLogin.status, 401);

  const newPwLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: "evening_rec",
      password: "newpassword99",
    }),
  });
  assert.equal(newPwLogin.status, 200);

  // 7. Deactivating user blocks login and invalidates existing session
  const createdUserCookie = `oliver_session=${encodeURIComponent(
    createSessionToken({
      username: "evening_rec",
      role: "reception",
      displayName: "استقبال مسائي",
    })
  )}`;
  const deactivateRes = await fetch(`${baseUrl}/api/users/${createdUser.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ is_active: false }),
  });
  assert.equal(deactivateRes.status, 200);

  const blockedMeRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: createdUserCookie },
  });
  assert.equal(blockedMeRes.status, 401);

  // 8. Admin cannot delete or deactivate themselves / last admin
  const adminRow = initialUsers.find(
    (u: { username: string }) => u.username === "admin"
  );
  const selfDeactivateRes = await fetch(`${baseUrl}/api/users/${adminRow.id}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
    },
    body: JSON.stringify({ is_active: false }),
  });
  assert.equal(selfDeactivateRes.status, 400);

  const selfDeleteRes = await fetch(`${baseUrl}/api/users/${adminRow.id}`, {
    method: "DELETE",
    headers: { Cookie: adminCookie },
  });
  assert.equal(selfDeleteRes.status, 400);

  // 9. Admin can delete the created user
  const delRes = await fetch(`${baseUrl}/api/users/${createdUser.id}`, {
    method: "DELETE",
    headers: { Cookie: adminCookie },
  });
  assert.equal(delRes.status, 200);
});

test("HTTP API: saved salon settings persist across logout and login with no-cache headers", async () => {
  const login1 = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "admin123" }),
  });
  assert.equal(login1.status, 200);
  const cookie1 = login1.headers.get("set-cookie")!.split(";")[0];

  const patchRes = await fetch(`${baseUrl}/api/settings`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie1,
    },
    body: JSON.stringify({
      lounge_name: "OLIVER VIP",
      work_start_time: "10:00",
      work_end_time: "22:00",
      default_calendar_view: "timeGridDay",
      slot_interval_minutes: 15,
    }),
  });
  assert.equal(patchRes.status, 200);

  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: "POST",
    headers: { Cookie: cookie1 },
  });
  assert.equal(logoutRes.status, 200);

  const login2 = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "admin123" }),
  });
  assert.equal(login2.status, 200);
  const cookie2 = login2.headers.get("set-cookie")!.split(";")[0];

  const getSettingsRes = await fetch(`${baseUrl}/api/settings`, {
    headers: { Cookie: cookie2 },
  });
  assert.equal(getSettingsRes.status, 200);
  assert.match(getSettingsRes.headers.get("cache-control") ?? "", /no-store/);
  assert.equal(getSettingsRes.headers.get("pragma"), "no-cache");

  const { settings } = await getSettingsRes.json();
  assert.equal(settings.lounge_name, "OLIVER VIP");
  assert.equal(settings.work_start_time, "10:00");
  assert.equal(settings.work_end_time, "22:00");
  assert.equal(settings.default_calendar_view, "timeGridDay");
  assert.equal(settings.slot_interval_minutes, 15);

  const getCalRes = await fetch(`${baseUrl}/api/calendar`, {
    headers: { Cookie: cookie2 },
  });
  assert.equal(getCalRes.status, 200);
  const calData = await getCalRes.json();
  assert.equal(calData.settings.lounge_name, "OLIVER VIP");
  assert.equal(calData.settings.default_calendar_view, "timeGridDay");
});

test("HTTP API: /api/calendar exposes stats and birthdays only to admin, not reception", async () => {
  const adminToken = createSessionToken({
    username: "admin",
    role: "admin",
    displayName: "مدير النظام",
  });
  const receptionToken = createSessionToken({
    username: "reception",
    role: "reception",
    displayName: "الاستقبال",
  });

  // Ensure at least one client has a birthday on a target date
  const createRes = await fetch(`${baseUrl}/api/clients`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: `oliver_session=${encodeURIComponent(adminToken)}`,
    },
    body: JSON.stringify({
      full_name: "عيد ميلاد",
      mobile_number: "0556667788",
      email: "bday@example.com",
      date_of_birth: "1999-03-10",
    }),
  });
  assert.equal(createRes.status, 201);

  const adminCalRes = await fetch(
    `${baseUrl}/api/calendar?birthdayDate=2026-03-10`,
    {
      headers: { Cookie: `oliver_session=${encodeURIComponent(adminToken)}` },
    }
  );
  assert.equal(adminCalRes.status, 200);
  const adminCal = await adminCalRes.json();
  assert.ok(adminCal.stats !== null && typeof adminCal.stats === "object");
  assert.ok(Array.isArray(adminCal.birthdaysToday));
  assert.ok(
    adminCal.birthdaysToday.some(
      (b: { full_name: string }) => b.full_name === "عيد ميلاد"
    )
  );

  const recCalRes = await fetch(
    `${baseUrl}/api/calendar?birthdayDate=2026-03-10`,
    {
      headers: {
        Cookie: `oliver_session=${encodeURIComponent(receptionToken)}`,
      },
    }
  );
  assert.equal(recCalRes.status, 200);
  const recCal = await recCalRes.json();
  assert.equal(recCal.stats, null);
  assert.deepEqual(recCal.birthdaysToday, []);
});

test("HTTP API: admin can manage staff working schedules & breaks; reception is blocked from editing", async () => {
  const adminToken = createSessionToken({
    username: "admin",
    role: "admin",
    displayName: "مدير النظام",
  });
  const receptionToken = createSessionToken({
    username: "reception",
    role: "reception",
    displayName: "الاستقبال",
  });
  const adminCookie = `oliver_session=${encodeURIComponent(adminToken)}`;
  const receptionCookie = `oliver_session=${encodeURIComponent(receptionToken)}`;

  const staffCreateRes = await fetch(`${baseUrl}/api/staff`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({ full_name: "موظفة الجدول" }),
  });
  assert.equal(staffCreateRes.status, 201);
  const { staff } = await staffCreateRes.json();

  // Reception cannot modify schedule or add breaks
  const recSchedRes = await fetch(`${baseUrl}/api/staff/${staff.id}/schedule`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: receptionCookie },
    body: JSON.stringify({ days: [] }),
  });
  assert.equal(recSchedRes.status, 403);

  const recBreakRes = await fetch(`${baseUrl}/api/staff/${staff.id}/breaks`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: receptionCookie },
    body: JSON.stringify({
      break_date: "2026-12-28",
      start_time: "13:00",
      end_time: "14:00",
    }),
  });
  assert.equal(recBreakRes.status, 403);

  // Admin sets weekly schedule & adds break
  const saveSchedRes = await fetch(`${baseUrl}/api/staff/${staff.id}/schedule`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({
      days: [
        {
          day_of_week: 1,
          is_working: true,
          start_time: "10:00",
          end_time: "19:00",
          break_start_time: "13:00",
          break_end_time: "14:00",
        },
      ],
    }),
  });
  assert.equal(saveSchedRes.status, 200);

  const addBreakRes = await fetch(`${baseUrl}/api/staff/${staff.id}/breaks`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: adminCookie },
    body: JSON.stringify({
      break_date: "2026-12-28",
      start_time: "16:00",
      end_time: "16:30",
      notes: "استراحة خاصة",
    }),
  });
  assert.equal(addBreakRes.status, 201);
  const { staffBreak } = await addBreakRes.json();

  // Calendar exposes staffSchedules & staffBreaks for rendering
  const calRes = await fetch(`${baseUrl}/api/calendar`, {
    headers: { Cookie: receptionCookie },
  });
  assert.equal(calRes.status, 200);
  const calData = await calRes.json();
  assert.ok(Array.isArray(calData.staffSchedules));
  assert.ok(Array.isArray(calData.staffBreaks));
  assert.ok(
    calData.staffBreaks.some((b: { id: string }) => b.id === staffBreak.id)
  );

  // Admin deletes break
  const delBreakRes = await fetch(
    `${baseUrl}/api/staff-breaks/${staffBreak.id}`,
    {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    }
  );
  assert.equal(delBreakRes.status, 200);
});
