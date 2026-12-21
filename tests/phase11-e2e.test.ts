import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";

const PORT = 3105;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "oliver-e2e-"));
const tempDbPath = path.join(tempDir, "e2e.db");

let serverProc: ChildProcess | null = null;

async function waitForServer(url: string, timeoutMs = 20000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Server did not respond at ${url} within ${timeoutMs}ms`);
}

test.before(async () => {
  const serverEntry = path.resolve(process.cwd(), "server", "index.ts");
  serverProc = spawn(
    process.execPath,
    ["--import", "./server/register-alias.mjs", serverEntry],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PORT: String(PORT),
        SQLITE_DB_PATH: tempDbPath,
      },
      stdio: "pipe",
    }
  );
  await waitForServer(`${BASE_URL}/api/calendar`);
});

test.after(async () => {
  if (serverProc && !serverProc.killed) {
    await new Promise<void>((resolve) => {
      const timeout = setTimeout(resolve, 2000);
      serverProc!.once("exit", () => {
        clearTimeout(timeout);
        resolve();
      });
      serverProc!.kill("SIGTERM");
    });
  }
  try {
    fs.rmSync(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 150,
    });
  } catch {
    // Temp dir cleanup best-effort on Windows
  }
});

test("Phase 11 E2E: All main pages render Arabic RTL without errors", async () => {
  const routes = [
    "/",
    "/appointments/new",
    "/off-days/new",
    "/clients",
    "/staff",
    "/services",
    "/reports",
    "/settings",
  ];

  for (const route of routes) {
    const res = await fetch(`${BASE_URL}${route}`);
    assert.equal(res.status, 200, `Expected 200 for ${route}`);
    const html = await res.text();
    assert.ok(html.includes('lang="ar"'), `Missing lang="ar" on ${route}`);
    assert.ok(html.includes('dir="rtl"'), `Missing dir="rtl" on ${route}`);
    assert.ok(html.includes("OLIVER"), `Missing OLIVER brand on ${route}`);
  }
});

test("Phase 11 E2E: Full appointment, client, off-day, report, and backup workflow", async () => {
  // 1. Calendar seeded data check
  const calRes = await fetch(`${BASE_URL}/api/calendar`);
  assert.equal(calRes.status, 200);
  const calData = await calRes.json();
  assert.ok(calData.staff.length >= 4);
  assert.ok(calData.appointments.length >= 1);

  const staffId = calData.staff[0].id;
  const clientSearchRes = await fetch(
    `${BASE_URL}/api/clients/search?q=${encodeURIComponent("ليان")}`
  );
  assert.equal(clientSearchRes.status, 200);
  const searchData = await clientSearchRes.json();
  assert.ok(searchData.clients.length >= 1);

  // 2. Create new client + verify required email/DOB, invalid DOB rejection & duplicate prevention
  const missingFieldsRes = await fetch(`${BASE_URL}/api/clients`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      full_name: "عميلة ناقصة",
      mobile_number: "0557770001",
    }),
  });
  assert.equal(missingFieldsRes.status, 400);

  const invalidYearRes = await fetch(`${BASE_URL}/api/clients`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      full_name: "عميلة بتاريخ خاطئ",
      mobile_number: "0557770002",
      email: "badyear@example.com",
      date_of_birth: "20002-12-21",
    }),
  });
  assert.equal(invalidYearRes.status, 400);

  const createClientRes = await fetch(`${BASE_URL}/api/clients`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      full_name: "سلمى اختبارية",
      mobile_number: "0557778889",
      email: "salma@example.com",
      date_of_birth: "1996-05-14",
    }),
  });
  assert.equal(createClientRes.status, 201);
  const { client: newClient } = await createClientRes.json();

  const dupClientRes = await fetch(`${BASE_URL}/api/clients`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      full_name: "سلمى مكررة",
      mobile_number: "٠٥٥٧٧٧٨٨٨٩",
      email: "salma2@example.com",
      date_of_birth: "1996-05-14",
    }),
  });
  assert.equal(dupClientRes.status, 400);

  // 3. Fetch active service & create appointment
  const svcRes = await fetch(`${BASE_URL}/api/services?activeOnly=true`);
  const { services } = await svcRes.json();
  assert.ok(services.length >= 1);
  const svc = services[0];

  const createApptRes = await fetch(`${BASE_URL}/api/appointments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: newClient.id,
      staff_id: staffId,
      appointment_date: "2026-12-29",
      start_time: "10:00",
      services: [
        {
          service_id: svc.id,
          service_name_snapshot: svc.name,
          price_snapshot: svc.default_price,
          duration_snapshot: svc.duration_minutes,
        },
      ],
      discount: 10,
      hair_length: "long",
    }),
  });
  assert.equal(createApptRes.status, 201);
  const { appointment: createdAppt } = await createApptRes.json();
  assert.equal(createdAppt.final_price, Math.max(0, svc.default_price - 10));

  // 4. Overlapping appointment must fail
  const overlapRes = await fetch(`${BASE_URL}/api/appointments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: newClient.id,
      staff_id: staffId,
      appointment_date: "2026-12-29",
      start_time: "10:15",
      services: [
        {
          service_id: svc.id,
          service_name_snapshot: svc.name,
          price_snapshot: svc.default_price,
          duration_snapshot: 30,
        },
      ],
    }),
  });
  assert.equal(overlapRes.status, 400);

  // 5. Off-day over existing appointment must return 409 conflict with affected appointments
  const offDayConflictRes = await fetch(`${BASE_URL}/api/off-days`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      staff_id: staffId,
      start_date: "2026-12-29",
      end_date: "2026-12-29",
    }),
  });
  assert.equal(offDayConflictRes.status, 409);
  const conflictBody = await offDayConflictRes.json();
  assert.ok(Array.isArray(conflictBody.conflicts));
  assert.equal(conflictBody.conflicts.length, 1);

  // 6. Verify detail & edit & client profile pages load 200
  for (const dynRoute of [
    `/appointments/${createdAppt.id}`,
    `/appointments/${createdAppt.id}/edit`,
    `/clients/${newClient.id}`,
    `/staff/${staffId}`,
  ]) {
    const r = await fetch(`${BASE_URL}${dynRoute}`);
    assert.equal(r.status, 200, `Expected 200 for ${dynRoute}`);
  }

  // 7. Complete appointment, check reports & exports
  const completeRes = await fetch(
    `${BASE_URL}/api/appointments/${createdAppt.id}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ statusOnly: "completed" }),
    }
  );
  assert.equal(completeRes.status, 200);

  const csvRes = await fetch(
    `${BASE_URL}/api/reports/export?from=2026-12-29&to=2026-12-29&format=csv`
  );
  assert.equal(csvRes.status, 200);
  const csvText = await csvRes.text();
  assert.ok(csvText.includes("سلمى اختبارية"));

  const xlsRes = await fetch(
    `${BASE_URL}/api/reports/export?from=2026-12-29&to=2026-12-29&format=excel`
  );
  assert.equal(xlsRes.status, 200);
  const xlsText = await xlsRes.text();
  assert.ok(xlsText.includes('ss:RightToLeft="1"'));

  // 8. Backup exports (JSON & SQLite binary)
  const jsonBackupRes = await fetch(`${BASE_URL}/api/settings/backup?type=json`);
  assert.equal(jsonBackupRes.status, 200);
  const jsonBackup = await jsonBackupRes.json();
  assert.ok(Array.isArray(jsonBackup.clients));

  const sqliteBackupRes = await fetch(
    `${BASE_URL}/api/settings/backup?type=sqlite`
  );
  assert.equal(sqliteBackupRes.status, 200);
  const sqliteBytes = new Uint8Array(await sqliteBackupRes.arrayBuffer());
  const header = new TextDecoder().decode(sqliteBytes.slice(0, 15));
  assert.equal(header, "SQLite format 3");

  // 9. Delete test appointment
  const delRes = await fetch(
    `${BASE_URL}/api/appointments/${createdAppt.id}`,
    { method: "DELETE" }
  );
  assert.equal(delRes.status, 200);
});
