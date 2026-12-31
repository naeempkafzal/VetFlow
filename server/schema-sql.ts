/**
 * PostgreSQL DDL for VetFlow — single runtime source of truth.
 * Mirrors shared/schema.ts (Drizzle ORM). Idempotent: safe to re-run.
 *
 * - SCHEMA_SQL: complete schema for a fresh database (auto-applied on first
 *   boot and by `npm run db:init`).
 * - MIGRATION_SQL: idempotent ALTERs for databases created by older VetFlow
 *   versions (adds the new tables/columns without touching existing data).
 */

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS app_users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'veterinarian', 'reception', 'billing', 'inventory', 'read_only')),
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  session_version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS auth_login_limits (
  throttle_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS owners (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  area TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS animals (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER REFERENCES owners(id),
  name TEXT NOT NULL,
  species TEXT NOT NULL,
  breed TEXT,
  age INTEGER,
  weight NUMERIC(6, 2),
  weight_unit TEXT DEFAULT 'kg',
  prior_history TEXT,
  last_vaccine_date TIMESTAMP,
  owner_name TEXT NOT NULL,
  owner_contact TEXT,
  location TEXT
);

CREATE TABLE IF NOT EXISTS visit_records (
  id SERIAL PRIMARY KEY,
  animal_id INTEGER NOT NULL,
  visit_date TIMESTAMP DEFAULT NOW() NOT NULL,
  symptoms TEXT,
  diagnosis TEXT NOT NULL,
  treatment TEXT NOT NULL,
  medications TEXT,
  veterinarian_name TEXT,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS visit_attachments (
  id SERIAL PRIMARY KEY,
  visit_id INTEGER NOT NULL REFERENCES visit_records(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory (
  id SERIAL PRIMARY KEY,
  item_name TEXT NOT NULL,
  category TEXT,
  current_stock INTEGER NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'pcs',
  min_stock_level INTEGER NOT NULL DEFAULT 5,
  last_updated TIMESTAMP DEFAULT NOW(),
  cost NUMERIC(10, 2) NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 10,
  initial_stock INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vaccine_protocols (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  species TEXT,
  dose_interval_days INTEGER NOT NULL DEFAULT 0,
  total_doses INTEGER NOT NULL DEFAULT 1,
  booster_interval_days INTEGER NOT NULL DEFAULT 365,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS vaccinations (
  id SERIAL PRIMARY KEY,
  animal_id INTEGER NOT NULL,
  vaccine_name TEXT NOT NULL,
  date_administered TIMESTAMP DEFAULT NOW() NOT NULL,
  next_due_date TIMESTAMP,
  administered_by TEXT
);

CREATE TABLE IF NOT EXISTS outbreaks (
  id SERIAL PRIMARY KEY,
  disease_name TEXT NOT NULL,
  location TEXT NOT NULL,
  province TEXT,
  geo_coordinates TEXT,
  advisory TEXT,
  status TEXT NOT NULL,
  reported_date TIMESTAMP DEFAULT NOW() NOT NULL,
  affected_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS appointments (
  id SERIAL PRIMARY KEY,
  animal_id INTEGER,
  owner_name TEXT NOT NULL,
  appointment_date TIMESTAMP NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  visit_mode TEXT NOT NULL DEFAULT 'CLINIC',
  duration_minutes INTEGER NOT NULL DEFAULT 30
);

CREATE TABLE IF NOT EXISTS billings (
  id SERIAL PRIMARY KEY,
  visit_id INTEGER REFERENCES visit_records(id) ON DELETE CASCADE,
  owner_id INTEGER,
  owner_name TEXT,
  description TEXT,
  total_amount NUMERIC(10, 2) NOT NULL,
  amount_paid NUMERIC(10, 2) NOT NULL DEFAULT 0,
  payment_method TEXT,
  rx_instructions TEXT,
  status TEXT NOT NULL DEFAULT 'unpaid',
  stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
  voided_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bill_items (
  id SERIAL PRIMARY KEY,
  bill_id INTEGER NOT NULL REFERENCES billings(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price NUMERIC(10, 2) NOT NULL,
  inventory_item_id INTEGER,
  unit_factor NUMERIC(10, 4) NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS bill_payments (
  id SERIAL PRIMARY KEY,
  bill_id INTEGER NOT NULL REFERENCES billings(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  paid_at TIMESTAMP DEFAULT NOW(),
  voided_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT,
  target_date TIMESTAMP NOT NULL,
  is_read BOOLEAN DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS owner_messages (
  id SERIAL PRIMARY KEY,
  animal_id INTEGER,
  bill_id INTEGER,
  owner_name TEXT,
  phone TEXT NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  language_mode TEXT NOT NULL DEFAULT 'URDU_SCRIPT',
  dedupe_key TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  sent_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_animals_owner_id ON animals (owner_id);
CREATE INDEX IF NOT EXISTS idx_visit_records_animal_id ON visit_records (animal_id);
CREATE INDEX IF NOT EXISTS idx_visit_attachments_visit_id ON visit_attachments (visit_id);
CREATE INDEX IF NOT EXISTS idx_vaccinations_animal_id ON vaccinations (animal_id);
CREATE INDEX IF NOT EXISTS idx_vaccinations_next_due_date ON vaccinations (next_due_date);
CREATE INDEX IF NOT EXISTS idx_appointments_appointment_date ON appointments (appointment_date);
CREATE INDEX IF NOT EXISTS idx_bill_payments_bill_id ON bill_payments (bill_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications (is_read);
`;

/**
 * Idempotent migration for databases created before the billing-ledger /
 * owner-split release. Runs on every boot for existing installs; every
 * statement is a no-op when the column/table already exists.
 */
export const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS app_users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'veterinarian', 'reception', 'billing', 'inventory', 'read_only')),
  password_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  session_version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS auth_login_limits (
  throttle_key TEXT PRIMARY KEY,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS owners (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  area TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
ALTER TABLE animals ADD COLUMN IF NOT EXISTS owner_id INTEGER;
ALTER TABLE animals ADD COLUMN IF NOT EXISTS weight NUMERIC(6, 2);
ALTER TABLE animals ADD COLUMN IF NOT EXISTS weight_unit TEXT DEFAULT 'kg';
ALTER TABLE animals ADD COLUMN IF NOT EXISTS prior_history TEXT;
ALTER TABLE animals ADD COLUMN IF NOT EXISTS last_vaccine_date TIMESTAMP;

CREATE TABLE IF NOT EXISTS visit_attachments (
  id SERIAL PRIMARY KEY,
  visit_id INTEGER NOT NULL REFERENCES visit_records(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vaccine_protocols (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  species TEXT,
  dose_interval_days INTEGER NOT NULL DEFAULT 0,
  total_doses INTEGER NOT NULL DEFAULT 1,
  booster_interval_days INTEGER NOT NULL DEFAULT 365,
  notes TEXT
);

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS visit_mode TEXT NOT NULL DEFAULT 'CLINIC';
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS duration_minutes INTEGER NOT NULL DEFAULT 30;

ALTER TABLE billings ADD COLUMN IF NOT EXISTS owner_id INTEGER;
ALTER TABLE billings ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(10, 2) NOT NULL DEFAULT 0;
ALTER TABLE billings ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE billings ADD COLUMN IF NOT EXISTS rx_instructions TEXT;
ALTER TABLE billings ADD COLUMN IF NOT EXISTS stock_deducted BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE billings ADD COLUMN IF NOT EXISTS voided_at TIMESTAMP;

-- Legacy backfill: bills recorded as binary 'paid' before the ledger release
-- get amount_paid = total so the recomputed status stays PAID after the
-- upgrade (idempotent: matched rows no longer have amount_paid = 0).
UPDATE billings SET amount_paid = total_amount WHERE status = 'paid' AND amount_paid = 0;

ALTER TABLE bill_items ADD COLUMN IF NOT EXISTS inventory_item_id INTEGER;
ALTER TABLE bill_items ADD COLUMN IF NOT EXISTS unit_factor NUMERIC(10, 4) NOT NULL DEFAULT 1;

CREATE TABLE IF NOT EXISTS bill_payments (
  id SERIAL PRIMARY KEY,
  bill_id INTEGER NOT NULL REFERENCES billings(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL,
  method TEXT NOT NULL DEFAULT 'cash',
  paid_at TIMESTAMP DEFAULT NOW(),
  voided_at TIMESTAMP
);

ALTER TABLE owner_messages ADD COLUMN IF NOT EXISTS bill_id INTEGER;
ALTER TABLE owner_messages ADD COLUMN IF NOT EXISTS language_mode TEXT NOT NULL DEFAULT 'URDU_SCRIPT';

CREATE INDEX IF NOT EXISTS idx_animals_owner_id ON animals (owner_id);
CREATE INDEX IF NOT EXISTS idx_visit_attachments_visit_id ON visit_attachments (visit_id);
CREATE INDEX IF NOT EXISTS idx_bill_payments_bill_id ON bill_payments (bill_id);
`;
