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
  createStaffBreak,
  deleteStaffBreak,
  getDayOfWeekFromIsoDate,
  listStaffBreaks,
  listStaffSchedules,
  saveStaffSchedule,
} from "@/lib/db/repositories/staffSchedules";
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

  // 2. Client CRUD + required email/DOB + birth date validation + duplicate normalized mobile prevention
  await assert.rejects(() =>
    createClient({
      full_name: "بدون بريد",
      mobile_number: "0550000001",
      email: "",
      date_of_birth: "1998-04-12",
    })
  );
  await assert.rejects(() =>
    createClient({
      full_name: "بدون ميلاد",
      mobile_number: "0550000002",
      email: "nodob@example.com",
      date_of_birth: "",
    })
  );
  for (const invalidDob of [
    "20002-12-21",
    "2099-01-01",
    "1899-12-31",
    "2000-02-30",
  ]) {
    await assert.rejects(
      () =>
        createClient({
          full_name: "ميلاد غير صالح",
          mobile_number: "0550000003",
          email: "baddob@example.com",
          date_of_birth: invalidDob,
        }),
      /تاريخ الميلاد/
    );
  }

  const client1 = await createClient({
    full_name: "ليان أحمد",
    mobile_number: "055-123-4567",
    email: "layan@example.com",
    date_of_birth: "1998-04-12",
    notes: "عميلة مميزة",
  });
  await assert.rejects(
    () =>
      createClient({
        full_name: "ليان مكررة",
        mobile_number: "٠٥٥١٢٣٤٥٦٧",
        email: "dup@example.com",
        date_of_birth: "1995-01-01",
      }),
    /مسجل مسبقاً/
  );
  assert.equal((await searchClients("ليان")).length, 1);
  assert.equal((await searchClients("055123")).length, 1);
  const client1Updated = await updateClient(client1.id, {
    notes: "ملاحظة محدثة",
  });
  assert.equal(client1Updated.notes, "ملاحظة محدثة");
  await assert.rejects(() =>
    updateClient(client1.id, { date_of_birth: "20002-12-21" })
  );
  await assert.rejects(() => updateClient(client1.id, { email: "" }));

  // Legacy client metadata updates (archive / admin_notes) must still succeed
  const db = await getDb();
  const legacyId = "99999999-9999-4999-8999-999999999901";
  const legacyNow = new Date().toISOString();
  await db.run(
    `INSERT INTO clients (id, full_name, mobile_number, normalized_mobile, email, date_of_birth, is_archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, NULL, 0, ?, ?)`,
    [legacyId, "عميلة قديمة", "0559990001", "0559990001", legacyNow, legacyNow]
  );
  const legacyNoted = await updateClient(legacyId, { admin_notes: "ملاحظة إدارية" });
  assert.equal(legacyNoted.admin_notes, "ملاحظة إدارية");
  const legacyArchived = await archiveClient(legacyId, true);
  assert.equal(legacyArchived.is_archived, true);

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

  // 10. Staff weekly working schedule + recurring break + date-specific breaks
  // 2026-12-27 is Sunday (day_of_week = 0), 2026-12-28 is Monday (day_of_week = 1)
  assert.equal(getDayOfWeekFromIsoDate("2026-12-27"), 0);
  assert.equal(getDayOfWeekFromIsoDate("2026-12-28"), 1);

  await saveStaffSchedule(staff2.id, [
    {
      day_of_week: 0,
      is_working: false,
      start_time: "09:00",
      end_time: "18:00",
      break_start_time: null,
      break_end_time: null,
    },
    {
      day_of_week: 1,
      is_working: true,
      start_time: "10:00",
      end_time: "18:00",
      break_start_time: "13:00",
      break_end_time: "14:00",
    },
  ]);
  assert.equal((await listStaffSchedules(staff2.id)).length, 2);

  // Booking on non-working day (Sunday 2026-12-27) fails
  await assert.rejects(
    () =>
      createAppointment({
        client_id: client1.id,
        staff_id: staff2.id,
        appointment_date: "2026-12-27",
        start_time: "11:00",
        services: [
          {
            service_id: svc2.id,
            service_name_snapshot: svc2.name,
            price_snapshot: 100,
            duration_snapshot: 30,
          },
        ],
      }),
    /لا يعمل/
  );

  // Booking outside shift hours (09:30 on Monday when shift starts at 10:00) fails
  await assert.rejects(
    () =>
      createAppointment({
        client_id: client1.id,
        staff_id: staff2.id,
        appointment_date: "2026-12-28",
        start_time: "09:30",
        services: [
          {
            service_id: svc2.id,
            service_name_snapshot: svc2.name,
            price_snapshot: 100,
            duration_snapshot: 30,
          },
        ],
      }),
    /خارج ساعات عمل/
  );

  // Booking overlapping recurring break (12:45 - 13:15 overlaps 13:00 - 14:00) fails
  await assert.rejects(
    () =>
      createAppointment({
        client_id: client1.id,
        staff_id: staff2.id,
        appointment_date: "2026-12-28",
        start_time: "12:45",
        services: [
          {
            service_id: svc2.id,
            service_name_snapshot: svc2.name,
            price_snapshot: 100,
            duration_snapshot: 30,
          },
        ],
      }),
    /استراحة/
  );

  // Date-specific break blocks bookings during that window and rejects conflict with existing appointment
  const specificBreak = await createStaffBreak({
    staff_id: staff2.id,
    break_date: "2026-12-28",
    start_time: "16:00",
    end_time: "16:30",
    notes: "استراحة قصيرة",
  });
  assert.equal((await listStaffBreaks({ staffId: staff2.id })).length, 1);

  await assert.rejects(
    () =>
      createAppointment({
        client_id: client1.id,
        staff_id: staff2.id,
        appointment_date: "2026-12-28",
        start_time: "16:00",
        services: [
          {
            service_id: svc2.id,
            service_name_snapshot: svc2.name,
            price_snapshot: 100,
            duration_snapshot: 30,
          },
        ],
      }),
    /استراحة/
  );

  // Booking valid working slot succeeds
  const validAppt = await createAppointment({
    client_id: client1.id,
    staff_id: staff2.id,
    appointment_date: "2026-12-28",
    start_time: "11:00",
    services: [
      {
        service_id: svc2.id,
        service_name_snapshot: svc2.name,
        price_snapshot: 100,
        duration_snapshot: 30,
      },
    ],
  });
  assert.equal(validAppt.end_time, "11:30");

  // Adding a break overlapping an existing scheduled appointment fails
  await assert.rejects(
    () =>
      createStaffBreak({
        staff_id: staff2.id,
        break_date: "2026-12-28",
        start_time: "11:15",
        end_time: "11:45",
      }),
    /يتعارض/
  );

  await deleteStaffBreak(specificBreak.id);
  assert.equal((await listStaffBreaks({ staffId: staff2.id })).length, 0);
});
