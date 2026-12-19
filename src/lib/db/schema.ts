import type { DatabaseSync } from "node:sqlite";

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
`;

export function runMigrations(db: DatabaseSync): void {
  db.exec(INITIAL_SCHEMA_SQL);

  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)`
  ).run("20261210_0001_initial_sqlite", now);

  db.prepare(
    `INSERT OR IGNORE INTO salon_settings (
      id, lounge_name, currency_code, currency_symbol, timezone,
      work_start_time, work_end_time, default_duration_minutes,
      default_calendar_view, slot_interval_minutes, updated_at
    ) VALUES (1, 'OLIVER BEAUTY LOUNGE', 'SYP', 'ل.س', 'Asia/Damascus', '09:00', '21:00', 60, 'timeGridWeek', 30, ?)`
  ).run(now);

  const sypMig = db
    .prepare("SELECT 1 AS applied FROM schema_migrations WHERE version = ?")
    .get("20261210_0002_syp_damascus_defaults") as { applied?: number } | undefined;

  if (!sypMig?.applied) {
    db.prepare(
      `UPDATE salon_settings
       SET currency_code = 'SYP', currency_symbol = 'ل.س', timezone = 'Asia/Damascus', updated_at = ?
       WHERE id = 1`
    ).run(now);
    db.prepare(
      `INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)`
    ).run("20261210_0002_syp_damascus_defaults", now);
  }

  const pastelMig = db
    .prepare("SELECT 1 AS applied FROM schema_migrations WHERE version = ?")
    .get("20261211_0003_pastel_staff_colors") as { applied?: number } | undefined;

  if (!pastelMig?.applied) {
    const legacyToPastel: Array<[string, string]> = [
      ["#76502D", "#94B7DA"],
      ["#A77A43", "#E5A3B3"],
      ["#8C7A5B", "#A8C686"],
      ["#9C6B4E", "#EBB493"],
      ["#7A7B56", "#C8ADD9"],
    ];
    const updateStaffColor = db.prepare(
      `UPDATE staff SET calendar_color = ?, updated_at = ? WHERE upper(calendar_color) = ?`
    );
    for (const [legacyHex, pastelHex] of legacyToPastel) {
      updateStaffColor.run(pastelHex, now, legacyHex);
    }
    db.prepare(
      `INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)`
    ).run("20261211_0003_pastel_staff_colors", now);
  }

  const pastelV2Mig = db
    .prepare("SELECT 1 AS applied FROM schema_migrations WHERE version = ?")
    .get("20261211_0004_refined_pastel_swatches") as { applied?: number } | undefined;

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
    const updateStaffColor = db.prepare(
      `UPDATE staff SET calendar_color = ?, updated_at = ? WHERE upper(calendar_color) = ?`
    );
    for (const [prevHex, refinedHex] of refineMap) {
      updateStaffColor.run(refinedHex, now, prevHex);
    }
    db.prepare(
      `INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)`
    ).run("20261211_0004_refined_pastel_swatches", now);
  }

  const luxuryMutedMig = db
    .prepare("SELECT 1 AS applied FROM schema_migrations WHERE version = ?")
    .get("20261211_0005_luxury_muted_staff_colors") as { applied?: number } | undefined;

  if (!luxuryMutedMig?.applied) {
    const mutedMap: Array<[string, string]> = [
      ["#8FB6DE", "#8FA8BD"],
      ["#E89BAE", "#C98791"],
      ["#F0B78C", "#D49B70"],
      ["#A9C88B", "#91A77C"],
      ["#C7AEE0", "#A795B5"],
    ];
    const updateStaffColor = db.prepare(
      `UPDATE staff SET calendar_color = ?, updated_at = ? WHERE upper(calendar_color) = ?`
    );
    for (const [prevHex, mutedHex] of mutedMap) {
      updateStaffColor.run(mutedHex, now, prevHex);
    }
    db.prepare(
      `INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)`
    ).run("20261211_0005_luxury_muted_staff_colors", now);
  }

  const adminNotesMig = db
    .prepare("SELECT 1 AS applied FROM schema_migrations WHERE version = ?")
    .get("20261216_0006_client_admin_notes") as { applied?: number } | undefined;

  if (!adminNotesMig?.applied) {
    const cols = db
      .prepare(`PRAGMA table_info(clients)`)
      .all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === "admin_notes")) {
      db.exec(`ALTER TABLE clients ADD COLUMN admin_notes TEXT;`);
    }
    db.prepare(
      `INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)`
    ).run("20261216_0006_client_admin_notes", now);
  }

  const totpMig = db
    .prepare("SELECT 1 AS applied FROM schema_migrations WHERE version = ?")
    .get("20261219_0007_admin_totp") as { applied?: number } | undefined;

  if (!totpMig?.applied) {
    const cols = db
      .prepare(`PRAGMA table_info(salon_settings)`)
      .all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === "admin_totp_enabled")) {
      db.exec(
        `ALTER TABLE salon_settings ADD COLUMN admin_totp_enabled INTEGER NOT NULL DEFAULT 0;`
      );
    }
    if (!cols.some((c) => c.name === "admin_totp_secret")) {
      db.exec(`ALTER TABLE salon_settings ADD COLUMN admin_totp_secret TEXT;`);
    }
    db.prepare(
      `INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)`
    ).run("20261219_0007_admin_totp", now);
  }
}
