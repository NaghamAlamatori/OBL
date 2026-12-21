import crypto from "node:crypto";
import type { DbClient } from "@/lib/db";
import { hashPassword } from "@/lib/password";

export const INITIAL_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

-- 1. Staff (business records, NOT application users)
CREATE TABLE IF NOT EXISTS staff (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  date_of_birth TEXT,
  date_of_joining TEXT,
  mobile_number TEXT,
  email TEXT,
  notes TEXT,
  calendar_color TEXT NOT NULL DEFAULT '#A77A43' CHECK (calendar_color GLOB '#[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]'),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_active_name ON staff (is_active, full_name);

-- 2. Clients
CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) > 0),
  mobile_number TEXT NOT NULL CHECK (length(trim(mobile_number)) > 0),
  normalized_mobile TEXT NOT NULL UNIQUE CHECK (length(normalized_mobile) > 0),
  email TEXT,
  date_of_birth TEXT,
  notes TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_clients_mobile ON clients (mobile_number);
CREATE INDEX IF NOT EXISTS idx_clients_full_name ON clients (full_name);
CREATE INDEX IF NOT EXISTS idx_clients_email ON clients (email);
CREATE INDEX IF NOT EXISTS idx_clients_archived ON clients (is_archived, created_at DESC);

-- 3. Services
CREATE TABLE IF NOT EXISTS services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) > 0),
  description TEXT,
  default_price REAL NOT NULL DEFAULT 0 CHECK (default_price >= 0),
  duration_minutes INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes > 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_services_active_name ON services (is_active, name);

-- 4. Staff Off Days
CREATE TABLE IF NOT EXISTS staff_off_days (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_staff_off_days_lookup
  ON staff_off_days (staff_id, start_date, end_date);

-- 5. Appointments
CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT,
  appointment_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  total_price REAL NOT NULL DEFAULT 0 CHECK (total_price >= 0),
  discount REAL NOT NULL DEFAULT 0 CHECK (discount >= 0),
  final_price REAL NOT NULL DEFAULT 0 CHECK (final_price >= 0),
  notes TEXT,
  future_plan TEXT,
  hair_length TEXT CHECK (hair_length IS NULL OR hair_length IN ('short', 'medium', 'long', 'very_long')),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled', 'no_show')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_time > start_time),
  CHECK (abs(final_price - max(0, total_price - discount)) < 0.001)
);

CREATE INDEX IF NOT EXISTS idx_appointments_date_staff
  ON appointments (appointment_date, staff_id, start_time);
CREATE INDEX IF NOT EXISTS idx_appointments_client
  ON appointments (client_id, appointment_date DESC);
CREATE INDEX IF NOT EXISTS idx_appointments_status_date
  ON appointments (status, appointment_date);

-- Database-level triggers preventing overlapping scheduled appointments and off-day bookings
CREATE TRIGGER IF NOT EXISTS trg_appointments_prevent_offday_insert
BEFORE INSERT ON appointments
WHEN NEW.status = 'scheduled'
BEGIN
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM staff_off_days o
      WHERE o.staff_id = NEW.staff_id
        AND NEW.appointment_date BETWEEN o.start_date AND o.end_date
    )
    THEN RAISE(ABORT, 'STAFF_OFF_DAY_CONFLICT')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_appointments_prevent_offday_update
BEFORE UPDATE ON appointments
WHEN NEW.status = 'scheduled'
BEGIN
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM staff_off_days o
      WHERE o.staff_id = NEW.staff_id
        AND NEW.appointment_date BETWEEN o.start_date AND o.end_date
    )
    THEN RAISE(ABORT, 'STAFF_OFF_DAY_CONFLICT')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_appointments_prevent_overlap_insert
BEFORE INSERT ON appointments
WHEN NEW.status = 'scheduled'
BEGIN
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM appointments a
      WHERE a.staff_id = NEW.staff_id
        AND a.appointment_date = NEW.appointment_date
        AND a.status = 'scheduled'
        AND a.id <> NEW.id
        AND a.start_time < NEW.end_time
        AND a.end_time > NEW.start_time
    )
    THEN RAISE(ABORT, 'STAFF_TIME_CONFLICT')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_appointments_prevent_overlap_update
BEFORE UPDATE ON appointments
WHEN NEW.status = 'scheduled'
BEGIN
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM appointments a
      WHERE a.staff_id = NEW.staff_id
        AND a.appointment_date = NEW.appointment_date
        AND a.status = 'scheduled'
        AND a.id <> NEW.id
        AND a.start_time < NEW.end_time
        AND a.end_time > NEW.start_time
    )
    THEN RAISE(ABORT, 'STAFF_TIME_CONFLICT')
  END;
END;

-- 6. Appointment Services (immutable historical snapshots)
CREATE TABLE IF NOT EXISTS appointment_services (
  id TEXT PRIMARY KEY,
  appointment_id TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  service_id TEXT REFERENCES services(id) ON DELETE SET NULL,
  service_name_snapshot TEXT NOT NULL CHECK (length(trim(service_name_snapshot)) > 0),
  price_snapshot REAL NOT NULL DEFAULT 0 CHECK (price_snapshot >= 0),
  duration_snapshot INTEGER NOT NULL DEFAULT 30 CHECK (duration_snapshot > 0),
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_appointment_services_appointment
  ON appointment_services (appointment_id);

-- 7. Salon Settings (single-row configuration)
CREATE TABLE IF NOT EXISTS salon_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  lounge_name TEXT NOT NULL DEFAULT 'OLIVER BEAUTY LOUNGE',
  currency_code TEXT NOT NULL DEFAULT 'SYP',
  currency_symbol TEXT NOT NULL DEFAULT 'ل.س',
  timezone TEXT NOT NULL DEFAULT 'Asia/Damascus',
  work_start_time TEXT NOT NULL DEFAULT '09:00',
  work_end_time TEXT NOT NULL DEFAULT '21:00',
  default_duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (default_duration_minutes > 0),
  default_calendar_view TEXT NOT NULL DEFAULT 'timeGridWeek' CHECK (default_calendar_view IN ('timeGridDay', 'timeGridWeek', 'dayGridMonth')),
  slot_interval_minutes INTEGER NOT NULL DEFAULT 30 CHECK (slot_interval_minutes IN (15, 30, 60)),
  updated_at TEXT NOT NULL,
  CHECK (work_end_time > work_start_time)
);

-- 8. Application Users (login accounts & roles)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE CHECK (length(trim(username)) >= 3),
  display_name TEXT NOT NULL CHECK (length(trim(display_name)) > 0),
  password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
  role TEXT NOT NULL DEFAULT 'reception' CHECK (role IN ('admin', 'reception')),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_role_active ON users (role, is_active);

-- 9. Staff Working Schedules (weekly hours & recurring daily break)
CREATE TABLE IF NOT EXISTS staff_schedules (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  is_working INTEGER NOT NULL DEFAULT 1 CHECK (is_working IN (0, 1)),
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  break_start_time TEXT,
  break_end_time TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (staff_id, day_of_week),
  CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_staff_schedules_staff
  ON staff_schedules (staff_id, day_of_week);

-- 10. Staff Date-Specific Break Times
CREATE TABLE IF NOT EXISTS staff_breaks (
  id TEXT PRIMARY KEY,
  staff_id TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  break_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_staff_breaks_lookup
  ON staff_breaks (staff_id, break_date, start_time, end_time);
`;

const MYSQL_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(128) PRIMARY KEY,
    applied_at VARCHAR(32) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS staff (
    id VARCHAR(36) PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    date_of_birth VARCHAR(10),
    date_of_joining VARCHAR(10),
    mobile_number VARCHAR(64),
    email VARCHAR(255),
    notes TEXT,
    calendar_color VARCHAR(7) NOT NULL DEFAULT '#A77A43',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    INDEX idx_staff_active_name (is_active, full_name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS clients (
    id VARCHAR(36) PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    mobile_number VARCHAR(64) NOT NULL,
    normalized_mobile VARCHAR(64) NOT NULL UNIQUE,
    email VARCHAR(255),
    date_of_birth VARCHAR(10),
    notes TEXT,
    admin_notes TEXT,
    is_archived TINYINT(1) NOT NULL DEFAULT 0,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    INDEX idx_clients_mobile (mobile_number),
    INDEX idx_clients_full_name (full_name),
    INDEX idx_clients_email (email),
    INDEX idx_clients_archived (is_archived, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS services (
    id VARCHAR(36) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    default_price DOUBLE NOT NULL DEFAULT 0,
    duration_minutes INT NOT NULL DEFAULT 30,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    INDEX idx_services_active_name (is_active, name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS staff_off_days (
    id VARCHAR(36) PRIMARY KEY,
    staff_id VARCHAR(36) NOT NULL,
    start_date VARCHAR(10) NOT NULL,
    end_date VARCHAR(10) NOT NULL,
    notes TEXT,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    INDEX idx_staff_off_days_lookup (staff_id, start_date, end_date),
    CONSTRAINT fk_off_days_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS appointments (
    id VARCHAR(36) PRIMARY KEY,
    client_id VARCHAR(36) NOT NULL,
    staff_id VARCHAR(36) NOT NULL,
    appointment_date VARCHAR(10) NOT NULL,
    start_time VARCHAR(5) NOT NULL,
    end_time VARCHAR(5) NOT NULL,
    total_price DOUBLE NOT NULL DEFAULT 0,
    discount DOUBLE NOT NULL DEFAULT 0,
    final_price DOUBLE NOT NULL DEFAULT 0,
    notes TEXT,
    future_plan TEXT,
    hair_length VARCHAR(16),
    status VARCHAR(16) NOT NULL DEFAULT 'scheduled',
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    INDEX idx_appointments_date_staff (appointment_date, staff_id, start_time),
    INDEX idx_appointments_client (client_id, appointment_date),
    INDEX idx_appointments_status_date (status, appointment_date),
    CONSTRAINT fk_appointments_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT,
    CONSTRAINT fk_appointments_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS appointment_services (
    id VARCHAR(36) PRIMARY KEY,
    appointment_id VARCHAR(36) NOT NULL,
    service_id VARCHAR(36),
    service_name_snapshot VARCHAR(255) NOT NULL,
    price_snapshot DOUBLE NOT NULL DEFAULT 0,
    duration_snapshot INT NOT NULL DEFAULT 30,
    created_at VARCHAR(32) NOT NULL,
    INDEX idx_appointment_services_appointment (appointment_id),
    CONSTRAINT fk_appt_svc_appointment FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
    CONSTRAINT fk_appt_svc_service FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS salon_settings (
    id INT PRIMARY KEY,
    lounge_name VARCHAR(255) NOT NULL DEFAULT 'OLIVER BEAUTY LOUNGE',
    currency_code VARCHAR(16) NOT NULL DEFAULT 'SYP',
    currency_symbol VARCHAR(16) NOT NULL DEFAULT 'ل.س',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Damascus',
    work_start_time VARCHAR(5) NOT NULL DEFAULT '09:00',
    work_end_time VARCHAR(5) NOT NULL DEFAULT '21:00',
    default_duration_minutes INT NOT NULL DEFAULT 60,
    default_calendar_view VARCHAR(32) NOT NULL DEFAULT 'timeGridWeek',
    slot_interval_minutes INT NOT NULL DEFAULT 30,
    admin_totp_enabled TINYINT(1) NOT NULL DEFAULT 0,
    admin_totp_secret TEXT,
    updated_at VARCHAR(32) NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    username VARCHAR(64) NOT NULL UNIQUE,
    display_name VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL DEFAULT 'reception',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    INDEX idx_users_role_active (role, is_active)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS staff_schedules (
    id VARCHAR(36) PRIMARY KEY,
    staff_id VARCHAR(36) NOT NULL,
    day_of_week INT NOT NULL,
    is_working TINYINT(1) NOT NULL DEFAULT 1,
    start_time VARCHAR(5) NOT NULL,
    end_time VARCHAR(5) NOT NULL,
    break_start_time VARCHAR(5),
    break_end_time VARCHAR(5),
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    UNIQUE KEY uq_staff_schedule_day (staff_id, day_of_week),
    INDEX idx_staff_schedules_staff (staff_id, day_of_week),
    CONSTRAINT fk_staff_schedules_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

  `CREATE TABLE IF NOT EXISTS staff_breaks (
    id VARCHAR(36) PRIMARY KEY,
    staff_id VARCHAR(36) NOT NULL,
    break_date VARCHAR(10) NOT NULL,
    start_time VARCHAR(5) NOT NULL,
    end_time VARCHAR(5) NOT NULL,
    notes TEXT,
    created_at VARCHAR(32) NOT NULL,
    updated_at VARCHAR(32) NOT NULL,
    INDEX idx_staff_breaks_lookup (staff_id, break_date, start_time, end_time),
    CONSTRAINT fk_staff_breaks_staff FOREIGN KEY (staff_id) REFERENCES staff(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

async function hasColumn(
  db: DbClient,
  tableName: string,
  columnName: string
): Promise<boolean> {
  if (db.dialect === "mysql") {
    const row = await db.get<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [tableName, columnName]
    );
    return Number(row?.cnt ?? 0) > 0;
  }

  const cols = await db.all<{ name: string }>(`PRAGMA table_info(${tableName})`);
  return cols.some((c) => c.name === columnName);
}

export async function runMigrations(db: DbClient): Promise<void> {
  if (db.dialect === "mysql") {
    for (const stmt of MYSQL_SCHEMA_STATEMENTS) {
      await db.exec(stmt);
    }
  } else {
    await db.exec(INITIAL_SCHEMA_SQL);
  }

  const insertIgnoreVerb =
    db.dialect === "mysql" ? "INSERT IGNORE" : "INSERT OR IGNORE";
  const now = new Date().toISOString();

  await db.run(
    `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
    ["20261210_0001_initial_sqlite", now]
  );

  await db.run(
    `${insertIgnoreVerb} INTO salon_settings (
      id, lounge_name, currency_code, currency_symbol, timezone,
      work_start_time, work_end_time, default_duration_minutes,
      default_calendar_view, slot_interval_minutes, updated_at
    ) VALUES (1, 'OLIVER BEAUTY LOUNGE', 'SYP', 'ل.س', 'Asia/Damascus', '09:00', '21:00', 60, 'timeGridWeek', 30, ?)`,
    [now]
  );

  const sypMig = await db.get<{ applied?: number }>(
    "SELECT 1 AS applied FROM schema_migrations WHERE version = ?",
    ["20261210_0002_syp_damascus_defaults"]
  );

  if (!sypMig?.applied) {
    await db.run(
      `UPDATE salon_settings
       SET currency_code = 'SYP', currency_symbol = 'ل.س', timezone = 'Asia/Damascus', updated_at = ?
       WHERE id = 1`,
      [now]
    );
    await db.run(
      `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
      ["20261210_0002_syp_damascus_defaults", now]
    );
  }

  const pastelMig = await db.get<{ applied?: number }>(
    "SELECT 1 AS applied FROM schema_migrations WHERE version = ?",
    ["20261211_0003_pastel_staff_colors"]
  );

  if (!pastelMig?.applied) {
    const legacyToPastel: Array<[string, string]> = [
      ["#76502D", "#94B7DA"],
      ["#A77A43", "#E5A3B3"],
      ["#8C7A5B", "#A8C686"],
      ["#9C6B4E", "#EBB493"],
      ["#7A7B56", "#C8ADD9"],
    ];
    for (const [legacyHex, pastelHex] of legacyToPastel) {
      await db.run(
        `UPDATE staff SET calendar_color = ?, updated_at = ? WHERE UPPER(calendar_color) = ?`,
        [pastelHex, now, legacyHex]
      );
    }
    await db.run(
      `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
      ["20261211_0003_pastel_staff_colors", now]
    );
  }

  const pastelV2Mig = await db.get<{ applied?: number }>(
    "SELECT 1 AS applied FROM schema_migrations WHERE version = ?",
    ["20261211_0004_refined_pastel_swatches"]
  );

  if (!pastelV2Mig?.applied) {
    const refineMap: Array<[string, string]> = [
      ["#F6D2BE", "#F0B78C"],
      ["#CFE2CE", "#A9C88B"],
      ["#CDE0EC", "#8FB6DE"],
      ["#EED9B7", "#E89BAE"],
      ["#94B7DA", "#8FB6DE"],
      ["#E5A3B3", "#E89BAE"],
      ["#A8C686", "#A9C88B"],
      ["#EBB493", "#F0B78C"],
      ["#C8ADD9", "#C7AEE0"],
    ];
    for (const [prevHex, refinedHex] of refineMap) {
      await db.run(
        `UPDATE staff SET calendar_color = ?, updated_at = ? WHERE UPPER(calendar_color) = ?`,
        [refinedHex, now, prevHex]
      );
    }
    await db.run(
      `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
      ["20261211_0004_refined_pastel_swatches", now]
    );
  }

  const luxuryMutedMig = await db.get<{ applied?: number }>(
    "SELECT 1 AS applied FROM schema_migrations WHERE version = ?",
    ["20261211_0005_luxury_muted_staff_colors"]
  );

  if (!luxuryMutedMig?.applied) {
    const mutedMap: Array<[string, string]> = [
      ["#8FB6DE", "#8FA8BD"],
      ["#E89BAE", "#C98791"],
      ["#F0B78C", "#D49B70"],
      ["#A9C88B", "#91A77C"],
      ["#C7AEE0", "#A795B5"],
    ];
    for (const [prevHex, mutedHex] of mutedMap) {
      await db.run(
        `UPDATE staff SET calendar_color = ?, updated_at = ? WHERE UPPER(calendar_color) = ?`,
        [mutedHex, now, prevHex]
      );
    }
    await db.run(
      `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
      ["20261211_0005_luxury_muted_staff_colors", now]
    );
  }

  const adminNotesMig = await db.get<{ applied?: number }>(
    "SELECT 1 AS applied FROM schema_migrations WHERE version = ?",
    ["20261216_0006_client_admin_notes"]
  );

  if (!adminNotesMig?.applied) {
    if (!(await hasColumn(db, "clients", "admin_notes"))) {
      await db.exec(`ALTER TABLE clients ADD COLUMN admin_notes TEXT`);
    }
    await db.run(
      `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
      ["20261216_0006_client_admin_notes", now]
    );
  }

  const totpMig = await db.get<{ applied?: number }>(
    "SELECT 1 AS applied FROM schema_migrations WHERE version = ?",
    ["20261219_0007_admin_totp"]
  );

  if (!totpMig?.applied) {
    if (!(await hasColumn(db, "salon_settings", "admin_totp_enabled"))) {
      await db.exec(
        `ALTER TABLE salon_settings ADD COLUMN admin_totp_enabled INT NOT NULL DEFAULT 0`
      );
    }
    if (!(await hasColumn(db, "salon_settings", "admin_totp_secret"))) {
      await db.exec(`ALTER TABLE salon_settings ADD COLUMN admin_totp_secret TEXT`);
    }
    await db.run(
      `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
      ["20261219_0007_admin_totp", now]
    );
  }

  const usersMig = await db.get<{ applied?: number }>(
    "SELECT 1 AS applied FROM schema_migrations WHERE version = ?",
    ["20261221_0008_users_table"]
  );

  if (!usersMig?.applied) {
    const existingUsersCount = await db.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM users"
    );
    if (Number(existingUsersCount?.count ?? 0) === 0) {
      const adminPassword = process.env.OLIVER_ADMIN_PASSWORD || "admin123";
      const receptionPassword =
        process.env.OLIVER_RECEPTION_PASSWORD || "reception123";

      await db.run(
        `${insertIgnoreVerb} INTO users (
          id, username, display_name, password_hash, role, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          crypto.randomUUID(),
          "admin",
          "مدير النظام",
          hashPassword(adminPassword),
          "admin",
          now,
          now,
        ]
      );
      await db.run(
        `${insertIgnoreVerb} INTO users (
          id, username, display_name, password_hash, role, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [
          crypto.randomUUID(),
          "reception",
          "الاستقبال",
          hashPassword(receptionPassword),
          "reception",
          now,
          now,
        ]
      );
    }

    await db.run(
      `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
      ["20261221_0008_users_table", now]
    );
  }

  await db.run(
    `${insertIgnoreVerb} INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
    ["20261221_0009_staff_schedules_and_breaks", now]
  );
}
