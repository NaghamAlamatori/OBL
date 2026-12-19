import type { DatabaseSync } from "node:sqlite";
import { normalizePhoneDigits } from "@/lib/utils";

function formatLocalDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function seedInitialSalonDataIfEmpty(db: DatabaseSync): void {
  const staffCount = db
    .prepare("SELECT COUNT(*) AS count FROM staff")
    .get() as { count: number };
  const servicesCount = db
    .prepare("SELECT COUNT(*) AS count FROM services")
    .get() as { count: number };
  const clientsCount = db
    .prepare("SELECT COUNT(*) AS count FROM clients")
    .get() as { count: number };

  if (
    staffCount.count > 0 ||
    servicesCount.count > 0 ||
    clientsCount.count > 0
  ) {
    return;
  }

  const now = new Date().toISOString();
  const today = formatLocalDateOffset(0);
  const tomorrow = formatLocalDateOffset(1);
  const yesterday = formatLocalDateOffset(-1);

  db.exec("BEGIN IMMEDIATE;");
  try {
    const staffRows = [
      {
        id: "11111111-1111-4111-8111-111111111101",
        full_name: "سارة العتيبي",
        mobile_number: "0933100101",
        email: "sara@oliverlounge.sy",
        calendar_color: "#8FA8BD",
        date_of_joining: "2024-02-01",
        notes: "تخصص قص وتسريحات",
      },
      {
        id: "11111111-1111-4111-8111-111111111102",
        full_name: "نور القحطاني",
        mobile_number: "0933100102",
        email: "noor@oliverlounge.sy",
        calendar_color: "#C98791",
        date_of_joining: "2024-05-15",
        notes: "تخصص صبغات وهايلايت",
      },
      {
        id: "11111111-1111-4111-8111-111111111103",
        full_name: "جنى الدوسري",
        mobile_number: "0933100103",
        email: "jana@oliverlounge.sy",
        calendar_color: "#91A77C",
        date_of_joining: "2025-01-10",
        notes: "تخصص علاجات الشعر والكيراتين",
      },
      {
        id: "11111111-1111-4111-8111-111111111104",
        full_name: "ريم السبيعي",
        mobile_number: "0933100104",
        email: "reem@oliverlounge.sy",
        calendar_color: "#D49B70",
        date_of_joining: "2025-04-01",
        notes: "تخصص العناية بالأظافر والسبا",
      },
    ];

    const insertStaff = db.prepare(`
      INSERT INTO staff (
        id, full_name, mobile_number, email, calendar_color,
        date_of_joining, notes, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    for (const s of staffRows) {
      insertStaff.run(
        s.id,
        s.full_name,
        s.mobile_number,
        s.email,
        s.calendar_color,
        s.date_of_joining,
        s.notes,
        now,
        now
      );
    }

    const serviceRows = [
      {
        id: "22222222-2222-4222-8222-222222222201",
        name: "قص شعر",
        description: "قص وتنسيق الشعر حسب شكل الوجه",
        default_price: 150,
        duration_minutes: 45,
      },
      {
        id: "22222222-2222-4222-8222-222222222202",
        name: "سشوار وتصفيف",
        description: "سشوار احترافي مع حماية حرارية",
        default_price: 100,
        duration_minutes: 45,
      },
      {
        id: "22222222-2222-4222-8222-222222222203",
        name: "صبغة جذور",
        description: "صبغة جذور خالية من الأمونيا مع ماسك مرطب",
        default_price: 280,
        duration_minutes: 90,
      },
      {
        id: "22222222-2222-4222-8222-222222222204",
        name: "علاج شعر بالكولاجين",
        description: "جلسة ترميم وتغذية عميقة للشعر",
        default_price: 420,
        duration_minutes: 90,
      },
      {
        id: "22222222-2222-4222-8222-222222222205",
        name: "مانيكير وبديكير سبا",
        description: "تنظيف وعناية كاملة باليدين والقدمين",
        default_price: 180,
        duration_minutes: 60,
      },
    ];

    const insertService = db.prepare(`
      INSERT INTO services (
        id, name, description, default_price, duration_minutes,
        is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `);

    for (const svc of serviceRows) {
      insertService.run(
        svc.id,
        svc.name,
        svc.description,
        svc.default_price,
        svc.duration_minutes,
        now,
        now
      );
    }

    const clientRows = [
      {
        id: "33333333-3333-4333-8333-333333333301",
        full_name: "ليان أحمد",
        mobile_number: "0551234567",
        email: "layan@example.com",
        date_of_birth: "1998-04-12",
        notes: "تفضيل القهوة المختصة بدون سكر",
      },
      {
        id: "33333333-3333-4333-8333-333333333302",
        full_name: "ميرا خالد",
        mobile_number: "0559876543",
        email: "mira@example.com",
        date_of_birth: "1995-09-20",
        notes: "حساسية خفيفة من الصبغات القوية",
      },
      {
        id: "33333333-3333-4333-8333-333333333303",
        full_name: "هبة علي",
        mobile_number: "0553210987",
        email: "heba@example.com",
        date_of_birth: "1997-01-15",
        notes: "متابعة جلسات علاج الشعر كل ٣ أسابيع",
      },
      {
        id: "33333333-3333-4333-8333-333333333304",
        full_name: "رنا محمد",
        mobile_number: "0554567890",
        email: "rana@example.com",
        date_of_birth: "1999-11-03",
        notes: null,
      },
    ];

    const insertClient = db.prepare(`
      INSERT INTO clients (
        id, full_name, mobile_number, normalized_mobile, email,
        date_of_birth, notes, is_archived, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `);

    for (const c of clientRows) {
      insertClient.run(
        c.id,
        c.full_name,
        c.mobile_number,
        normalizePhoneDigits(c.mobile_number),
        c.email,
        c.date_of_birth,
        c.notes,
        now,
        now
      );
    }

    // One sample off-day for ريم tomorrow
    db.prepare(`
      INSERT INTO staff_off_days (
        id, staff_id, start_date, end_date, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      "44444444-4444-4444-8444-444444444401",
      staffRows[3].id,
      tomorrow,
      tomorrow,
      "إجازة شخصية",
      now,
      now
    );

    // Sample appointments (yesterday completed, today scheduled)
    const insertAppt = db.prepare(`
      INSERT INTO appointments (
        id, client_id, staff_id, appointment_date, start_time, end_time,
        total_price, discount, final_price, notes, future_plan, hair_length,
        status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertApptSvc = db.prepare(`
      INSERT INTO appointment_services (
        id, appointment_id, service_id, service_name_snapshot,
        price_snapshot, duration_snapshot, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    // 1. Today 10:00 - ليان أحمد with سارة (قص + سشوار)
    insertAppt.run(
      "55555555-5555-4555-8555-555555555501",
      clientRows[0].id,
      staffRows[0].id,
      today,
      "10:00",
      "11:30",
      250,
      0,
      250,
      "قص أطراف مع تصفيف يومي",
      "تغذية شعر بعد ٣ أسابيع",
      "medium",
      "scheduled",
      now,
      now
    );
    insertApptSvc.run(
      "66666666-6666-4666-8666-666666666601",
      "55555555-5555-4555-8555-555555555501",
      serviceRows[0].id,
      "قص شعر",
      150,
      45,
      now
    );
    insertApptSvc.run(
      "66666666-6666-4666-8666-666666666602",
      "55555555-5555-4555-8555-555555555501",
      serviceRows[1].id,
      "سشوار وتصفيف",
      100,
      45,
      now
    );

    // 2. Today 11:30 - هبة علي with جنى (علاج شعر بالكولاجين)
    insertAppt.run(
      "55555555-5555-4555-8555-555555555502",
      clientRows[2].id,
      staffRows[2].id,
      today,
      "11:30",
      "13:00",
      420,
      20,
      400,
      "جلسة كولاجين ثانية",
      "متابعة بعد شهر",
      "long",
      "scheduled",
      now,
      now
    );
    insertApptSvc.run(
      "66666666-6666-4666-8666-666666666603",
      "55555555-5555-4555-8555-555555555502",
      serviceRows[3].id,
      "علاج شعر بالكولاجين",
      420,
      90,
      now
    );

    // 3. Yesterday completed - ميرا خالد with نور (صبغة جذور)
    insertAppt.run(
      "55555555-5555-4555-8555-555555555503",
      clientRows[1].id,
      staffRows[1].id,
      yesterday,
      "13:00",
      "14:30",
      280,
      0,
      280,
      "درجة بني دافئ 5.3",
      "توحيد لون بعد ٦ أسابيع",
      "medium",
      "completed",
      now,
      now
    );
    insertApptSvc.run(
      "66666666-6666-4666-8666-666666666604",
      "55555555-5555-4555-8555-555555555503",
      serviceRows[2].id,
      "صبغة جذور",
      280,
      90,
      now
    );

    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}
