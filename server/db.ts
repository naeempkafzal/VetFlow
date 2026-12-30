import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@shared/schema";

const connectionString = process.env.DATABASE_URL;

function looksLikePostgresUrl(url?: string): boolean {
  if (!url) return false;
  return /^postgres(ql)?:\/\//.test(url);
}

/**
 * True when DATABASE_URL is configured and points at a PostgreSQL server.
 * Anything else (missing, or e.g. a sqlite-style file: URL) means the app
 * runs in zero-config demo mode backed by in-memory storage.
 */
export const hasDatabase = looksLikePostgresUrl(connectionString);

// --- 1. SINGLETON POOL (for automation / init scripts) ---
export const pool = hasDatabase
  ? new Pool({
      connectionString,
      connectionTimeoutMillis: 5000,
    })
  : null;

// --- 2. DRIZZLE ORM INSTANCE (for standard routes) ---
export const db = pool ? drizzle(pool, { schema }) : null;

/**
 * Verifies the database is actually reachable (and that DATABASE_URL is a
 * valid PostgreSQL URL). Returns false on any failure so callers can fall
 * back to in-memory storage instead of crashing at request time.
 */
export async function pingDatabase(): Promise<boolean> {
  if (!pool) return false;
  try {
    await pool.query("SELECT 1");
    return true;
  } catch (err) {
    console.warn("⚠️  Database connection failed:", (err as Error).message);
    return false;
  }
}

// --- 3. TYPE EXPORTS ---
export type Animal = typeof schema.animals.$inferSelect;
export type InventoryItem = typeof schema.inventory.$inferSelect;
export type VisitRecord = typeof schema.visitRecords.$inferSelect;
export type Vaccination = typeof schema.vaccinations.$inferSelect;
export type Outbreak = typeof schema.outbreaks.$inferSelect;
export type Appointment = typeof schema.appointments.$inferSelect;
