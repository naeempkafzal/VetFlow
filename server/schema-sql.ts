/**
 * PostgreSQL DDL for VetFlow — single runtime source of truth.
 * Mirrors shared/schema.ts (Drizzle ORM). Idempotent: safe to re-run.
 * Applied automatically on first boot against a fresh database, and by
 * `npm run db:init`.
 */
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS animals (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  species TEXT NOT NULL,
  breed TEXT,
  age INTEGER,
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
  status TEXT NOT NULL DEFAULT 'scheduled'
);

CREATE TABLE IF NOT EXISTS billings (
  id SERIAL PRIMARY KEY,
  visit_id INTEGER REFERENCES visit_records(id) ON DELETE CASCADE,
  owner_name TEXT,
  description TEXT,
  total_amount NUMERIC(10, 2) NOT NULL,
  status TEXT NOT NULL DEFAULT 'unpaid',
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bill_items (
  id SERIAL PRIMARY KEY,
  bill_id INTEGER NOT NULL REFERENCES billings(id) ON DELETE CASCADE,
  description TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price NUMERIC(10, 2) NOT NULL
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
  owner_name TEXT,
  phone TEXT NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  dedupe_key TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  sent_at TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_visit_records_animal_id ON visit_records (animal_id);
CREATE INDEX IF NOT EXISTS idx_vaccinations_animal_id ON vaccinations (animal_id);
CREATE INDEX IF NOT EXISTS idx_vaccinations_next_due_date ON vaccinations (next_due_date);
CREATE INDEX IF NOT EXISTS idx_appointments_appointment_date ON appointments (appointment_date);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications (is_read);
`;
