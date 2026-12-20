import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "oliver-db-test-"));
const tempDbPath = path.join(tempDir, "test.db");
process.env.SQLITE_DB_PATH = tempDbPath;
process.env.OLIVER_SKIP_AUTO_SEED = "1";

import { getDb, resetDbForTesting, isDatabaseReady } from "@/lib/db";
import {
  createStaff,
  listStaff,
  toggleStaffActive,
  updateStaff,
} from "@/lib/db/repositories/staff";
import {
  archiveClient,
  createClient,
  getClientProfileStats,
  searchClients,
  updateClient,
} from "@/lib/db/repositories/clients";
import {
  createService,
  toggleServiceActive,
  updateService,
} from "@/lib/db/repositories/services";
import {
  createAppointment,
  deleteAppointment,
  getAppointmentById,
  updateAppointment,
  updateAppointmentStatus,
} from "@/lib/db/repositories/appointments";
import {
  createOffDay,
  deleteOffDay,
  OffDayConflictError,
} from "@/lib/db/repositories/offDays";
import {
  getSalonSettings,
  updateSalonSettings,
} from "@/lib/db/repositories/settings";
import { getReportsSummary } from "@/lib/db/repositories/reports";

test.after(async () => {
  await resetDbForTesting();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test("Phase 1: schema initialization and settings", async () => {
  assert.equal(await isDatabaseReady(), true);
  const db = await getDb();
  const tables = await db.all<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
  );
  const tableNames = tables.map((t) => t.name);
  for (const required of [
    "staff",
    "clients",
    "services",
    "staff_off_days",
    "appointments",
    "appointment_services",
    "salon_settings",
  ]) {
    assert.ok(tableNames.includes(required), `Missing table: ${required}`);
  }

  const settings = await getSalonSettings();
  assert.equal(settings.lounge_name, "OLIVER BEAUTY LOUNGE");
  assert.equal(settings.currency_code, "SYP");
  assert.equal(settings.currency_symbol, "ل.س");
  assert.equal(settings.timezone, "Asia/Damascus");
  const updated = await updateSalonSettings({
    ...settings,
    work_end_time: "22:00",
  });
  assert.equal(updated.work_end_time, "22:00");
  assert.equal(updated.currency_symbol, "ل.س");
});

test("Phase 1: staff, client duplicate protection, services, appointments, conflicts, and snapshots", async () => {
  // 1. Staff CRUD
  const staff1 = await createStaff({
    full_name: "سارة العتيبي",
    calendar_color: "#76502d",
    mobile_number: "0551001001",
  });
  const staff2 = await createStaff({
    full_name: "نور القحطاني",
    calendar_color: "#A77A43",
  });
  assert.equal((await listStaff()).length, 2);
  const staff1Updated = await updateStaff(staff1.id, {
    calendar_color: "#A77A43",
  });
  assert.equal(staff1Updated.calendar_color, "#A77A43");

  // 2. Client CRUD + duplicate normalized mobile prevention
  const client1 = await createClient({
    full_name: "ليان أحمد",
    mobile_number: "055-123-4567",
    email: "layan@example.com",
    notes: "عميلة مميزة",
  });
  await assert.rejects(
    () =>
      createClient({
        full_name: "ليان مكررة",
        mobile_number: "٠٥٥١٢٣٤٥٦٧",
      }),
    /مسجل مسبقاً/
  );
  assert.equal((await searchClients("ليان")).length, 1);
  assert.equal((await searchClients("055123")).length, 1);
  const client1Updated = await updateClient(client1.id, {
    notes: "ملاحظة محدثة",
  });
  assert.equal(client1Updated.notes, "ملاحظة محدثة");

  // 3. Service CRUD
  const svc1 = await createService({
    name: "قص شعر",
    default_price: 150,
    duration_minutes: 45,
  });
  const svc2 = await createService({
    name: "سشوار",
    default_price: 100,
    duration_minutes: 45,
  });

  // 4. Appointment creation (total duration = 90m -> 10:00 to 11:30, discount = 30 -> final = 220)
  const appt1 = await createAppointment({
    client_id: client1.id,
    staff_id: staff1.id,
    appointment_date: "2026-12-20",
    start_time: "10:00",
    services: [
      {
        service_id: svc1.id,
        service_name_snapshot: svc1.name,
        price_snapshot: svc1.default_price,
        duration_snapshot: svc1.duration_minutes,
      },
      {
        service_id: svc2.id,
        service_name_snapshot: svc2.name,
        price_snapshot: svc2.default_price,
        duration_snapshot: svc2.duration_minutes,
      },
    ],
    discount: 30,
    hair_length: "medium",
    future_plan: "ترطيب بعد شهر",
    notes: "حجز اختباري",
  });
  assert.equal(appt1.end_time, "11:30");
  assert.equal(appt1.total_price, 250);
  assert.equal(appt1.final_price, 220);
  assert.equal(appt1.services.length, 2);

  // 5. Historical snapshot preservation after modifying & archiving original service
  await updateService(svc1.id, { name: "قص شعر معدل", default_price: 999 });
  await toggleServiceActive(svc1.id, false);
  const reloadedAppt1 = (await getAppointmentById(appt1.id))!;
  assert.equal(reloadedAppt1.services[0].service_name_snapshot, "قص شعر");
  assert.equal(reloadedAppt1.services[0].price_snapshot, 150);

  // 6. Conflict prevention: overlapping time (10:30) fails, adjacent (11:30) succeeds
  await assert.rejects(
    () =>
      createAppointment({
        client_id: client1.id,
        staff_id: staff1.id,
        appointment_date: "2026-12-20",
        start_time: "10:30",
        services: [
          {
            service_id: svc2.id,
            service_name_snapshot: svc2.name,
            price_snapshot: svc2.default_price,
            duration_snapshot: 30,
          },
        ],
      }),
    /تعارض/
  );

  const appt2 = await createAppointment({
    client_id: client1.id,
    staff_id: staff1.id,
    appointment_date: "2026-12-20",
    start_time: "11:30",
    services: [
      {
        service_id: svc2.id,
        service_name_snapshot: svc2.name,
        price_snapshot: 100,
        duration_snapshot: 30,
      },
    ],
  });
  assert.equal(appt2.end_time, "12:00");

  // 7. Off-day conflict prevention & detection
  await assert.rejects(
    () =>
      createOffDay({
        staff_id: staff1.id,
        start_date: "2026-12-20",
        end_date: "2026-12-21",
        notes: "إجازة",
      }),
    (err: unknown) =>
      err instanceof OffDayConflictError && err.conflicts.length === 2
  );

  const offDay = await createOffDay({
    staff_id: staff2.id,
    start_date: "2026-12-22",
    end_date: "2026-12-24",
    notes: "إجازة ٣ أيام",
  });

  // Booking during staff2 off-day fails
  await assert.rejects(
    () =>
      createAppointment({
        client_id: client1.id,
        staff_id: staff2.id,
        appointment_date: "2026-12-23",
        start_time: "10:00",
        services: [
          {
            service_id: svc2.id,
            service_name_snapshot: svc2.name,
            price_snapshot: 100,
            duration_snapshot: 30,
          },
        ],
      }),
    /يوم عطلة/
  );

  await deleteOffDay(offDay.id);

  // 8. Status & Reports (only completed counts as revenue)
  await updateAppointmentStatus(appt1.id, "completed");
  await updateAppointmentStatus(appt2.id, "cancelled");

  const report = await getReportsSummary({
    fromDate: "2026-12-20",
    toDate: "2026-12-20",
  });
  assert.equal(report.totalAppointments, 2);
  assert.equal(report.completedAppointments, 1);
  assert.equal(report.cancelledAppointments, 1);
  assert.equal(report.totalRevenue, 220);
  assert.equal(report.totalDiscounts, 30);

  // 9. Update & Delete & Deactivate
  const appt3 = await createAppointment({
    client_id: client1.id,
    staff_id: staff2.id,
    appointment_date: "2026-12-25",
    start_time: "14:00",
    services: [
      {
        service_id: svc2.id,
        service_name_snapshot: svc2.name,
        price_snapshot: 100,
        duration_snapshot: 45,
      },
    ],
  });
  const updatedAppt3 = await updateAppointment(appt3.id, {
    client_id: client1.id,
    staff_id: staff2.id,
    appointment_date: "2026-12-25",
    start_time: "15:00",
    services: appt3.services,
    discount: 10,
    status: "scheduled",
  });
  assert.equal(updatedAppt3.start_time, "15:00");
  assert.equal(updatedAppt3.final_price, 90);
  await deleteAppointment(appt3.id);
  assert.equal(await getAppointmentById(appt3.id), null);

  // Deactivated staff cannot be booked for new appointments, historical remains
  await toggleStaffActive(staff1.id, false);
  await assert.rejects(
    () =>
      createAppointment({
        client_id: client1.id,
        staff_id: staff1.id,
        appointment_date: "2026-12-28",
        start_time: "10:00",
        services: [
          {
            service_id: svc2.id,
            service_name_snapshot: svc2.name,
            price_snapshot: 100,
            duration_snapshot: 30,
          },
        ],
      }),
    /غير نشط/
  );
  assert.equal((await getClientProfileStats(client1.id)).totalAppointments, 2);
  await archiveClient(client1.id, true);
  assert.equal((await getClientProfileStats(client1.id)).totalAppointments, 2);
});
