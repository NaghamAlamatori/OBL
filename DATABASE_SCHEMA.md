# OLIVER BEAUTY LOUNGE — DATABASE SCHEMA (SQLite)

## 1. Engine & Configuration
- **Database Engine:** SQLite (`node:sqlite` `DatabaseSync` built into Node.js 24+) stored at `data/oliver-beauty-lounge.db` (configurable via `SQLITE_DB_PATH`).
- **PRAGMAs enabled on every connection:**
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA busy_timeout = 5000;`
  - `PRAGMA synchronous = NORMAL;`
- All tables use UUID primary keys (generated via `crypto.randomUUID()`), strict `CHECK` constraints, foreign keys, indexes, and automatic `updated_at` triggers.
- No `auth` or user profile tables exist because the application is for a single operator with no in-app login.

---

## 2. Tables

### `staff`
Business records for salon specialists (not application users).
- `id`: `TEXT PRIMARY KEY` (UUID)
- `full_name`: `TEXT NOT NULL CHECK (length(trim(full_name)) > 0)`
- `date_of_birth`: `TEXT` (`YYYY-MM-DD`)
- `date_of_joining`: `TEXT` (`YYYY-MM-DD`)
- `mobile_number`: `TEXT`
- `email`: `TEXT`
- `notes`: `TEXT`
- `calendar_color`: `TEXT NOT NULL DEFAULT '#A77A43'` (hex color validated)
- `is_active`: `INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))`
- `created_at`: `TEXT NOT NULL` (ISO-8601)
- `updated_at`: `TEXT NOT NULL` (ISO-8601)

### `clients`
Salon clients with duplicate protection and soft-archiving support.
- `id`: `TEXT PRIMARY KEY` (UUID)
- `full_name`: `TEXT NOT NULL CHECK (length(trim(full_name)) > 0)`
- `mobile_number`: `TEXT NOT NULL CHECK (length(trim(mobile_number)) > 0)`
- `normalized_mobile`: `TEXT NOT NULL UNIQUE` (ASCII digits only, preventing accidental duplicates)
- `email`: `TEXT`
- `date_of_birth`: `TEXT`
- `notes`: `TEXT`
- `is_archived`: `INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1))`
- `created_at`: `TEXT NOT NULL`
- `updated_at`: `TEXT NOT NULL`
- **Indexes:** `idx_clients_mobile`, `idx_clients_full_name`, `idx_clients_email`, `idx_clients_archived`.

### `services`
Salon services catalog.
- `id`: `TEXT PRIMARY KEY` (UUID)
- `name`: `TEXT NOT NULL CHECK (length(trim(name)) > 0)`
- `description`: `TEXT`
- `default_price`: `REAL NOT NULL DEFAULT 0 CHECK (default_price >= 0)`
- `duration_minutes`: `INTEGER NOT NULL DEFAULT 30 CHECK (duration_minutes > 0)`
- `is_active`: `INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))`
- `created_at`: `TEXT NOT NULL`
- `updated_at`: `TEXT NOT NULL`

### `staff_off_days`
Single-day or multi-day staff leave intervals.
- `id`: `TEXT PRIMARY KEY` (UUID)
- `staff_id`: `TEXT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT`
- `start_date`: `TEXT NOT NULL` (`YYYY-MM-DD`)
- `end_date`: `TEXT NOT NULL` (`YYYY-MM-DD`, `CHECK (end_date >= start_date)`)
- `notes`: `TEXT`
- `created_at`: `TEXT NOT NULL`
- `updated_at`: `TEXT NOT NULL`
- **Index:** `idx_staff_off_days_lookup (staff_id, start_date, end_date)`.

### `appointments`
Scheduled salon appointments.
- `id`: `TEXT PRIMARY KEY` (UUID)
- `client_id`: `TEXT NOT NULL REFERENCES clients(id) ON DELETE RESTRICT`
- `staff_id`: `TEXT NOT NULL REFERENCES staff(id) ON DELETE RESTRICT`
- `appointment_date`: `TEXT NOT NULL` (`YYYY-MM-DD`)
- `start_time`: `TEXT NOT NULL` (`HH:MM`)
- `end_time`: `TEXT NOT NULL` (`HH:MM`, `CHECK (end_time > start_time)`)
- `total_price`: `REAL NOT NULL DEFAULT 0 CHECK (total_price >= 0)`
- `discount`: `REAL NOT NULL DEFAULT 0 CHECK (discount >= 0)`
- `final_price`: `REAL NOT NULL DEFAULT 0 CHECK (final_price >= 0 AND abs(final_price - max(0, total_price - discount)) < 0.001)`
- `notes`: `TEXT`
- `future_plan`: `TEXT`
- `hair_length`: `TEXT CHECK (hair_length IS NULL OR hair_length IN ('short', 'medium', 'long', 'very_long'))`
- `status`: `TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'completed', 'cancelled', 'no_show'))`
- `created_at`: `TEXT NOT NULL`
- `updated_at`: `TEXT NOT NULL`
- **Triggers:** `BEFORE INSERT` and `BEFORE UPDATE` conflict guards reject overlapping `scheduled` appointments for the same `staff_id` or appointments falling inside `staff_off_days`.
- **Indexes:** `idx_appointments_date_staff`, `idx_appointments_client`, `idx_appointments_status_date`.

### `appointment_services`
Immutable historical snapshots of services booked per appointment.
- `id`: `TEXT PRIMARY KEY` (UUID)
- `appointment_id`: `TEXT NOT NULL REFERENCES appointments(id) ON DELETE CASCADE`
- `service_id`: `TEXT REFERENCES services(id) ON DELETE SET NULL`
- `service_name_snapshot`: `TEXT NOT NULL`
- `price_snapshot`: `REAL NOT NULL CHECK (price_snapshot >= 0)`
- `duration_snapshot`: `INTEGER NOT NULL CHECK (duration_snapshot > 0)`
- `created_at`: `TEXT NOT NULL`
- **Index:** `idx_appointment_services_appointment`.

### `salon_settings`
Single-row configuration table (`id = 1`) for configurable currency, timezone, working hours, and calendar defaults.
- `id`: `INTEGER PRIMARY KEY CHECK (id = 1)`
- `lounge_name`: `TEXT NOT NULL DEFAULT 'OLIVER BEAUTY LOUNGE'`
- `currency_code`: `TEXT NOT NULL DEFAULT 'SYP'`
- `currency_symbol`: `TEXT NOT NULL DEFAULT 'ل.س'`
- `timezone`: `TEXT NOT NULL DEFAULT 'Asia/Damascus'`
- `work_start_time`: `TEXT NOT NULL DEFAULT '09:00'`
- `work_end_time`: `TEXT NOT NULL DEFAULT '21:00'` (`CHECK (work_end_time > work_start_time)`)
- `default_duration_minutes`: `INTEGER NOT NULL DEFAULT 60 CHECK (default_duration_minutes > 0)`
- `default_calendar_view`: `TEXT NOT NULL DEFAULT 'timeGridWeek' CHECK (default_calendar_view IN ('timeGridDay', 'timeGridWeek', 'dayGridMonth'))`
- `slot_interval_minutes`: `INTEGER NOT NULL DEFAULT 30 CHECK (slot_interval_minutes IN (15, 30, 60))`
- `updated_at`: `TEXT NOT NULL`

---

## 3. Security & Backup Strategy
- **Server-Only Access:** All SQLite reads and writes execute inside Next.js server code (`src/lib/db/`), never directly from browser code.
- **Database Backups:** Because SQLite is a single-file database (`data/oliver-beauty-lounge.db`), clean atomic backups can be taken via SQLite `VACUUM INTO 'backup.db'` (available via Settings/API backup action or scheduled cron script) alongside CSV/Excel exports.
