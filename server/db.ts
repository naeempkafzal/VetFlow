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

/**
 * Hosted PostgreSQL providers (Neon, Render, ...) refuse plaintext
 * connections, but node-postgres only enables TLS automatically when the
 * connection string itself carries sslmode=require. A copied URI without
 * that parameter would silently fail to connect, so enable TLS for any
 * non-local host. Verification is relaxed (rejectUnauthorized: false) so
 * providers whose CA is not in the system trust store still connect.
 */
export function sslOptionsFor(url: string): { rejectUnauthorized: false } | undefined {
  try {
    const host = new URL(url).hostname;
    const isLocal = ["localhost", "127.0.0.1", "::1", "0.0.0.0"].includes(host);
    return isLocal ? undefined : { rejectUnauthorized: false };
  } catch {
    return undefined;
  }
}

// --- 1. SINGLETON POOL (for automation / init scripts) ---
export const pool = hasDatabase
  ? new Pool({
      connectionString,
      connectionTimeoutMillis: 5000,
      ssl: hasDatabase ? sslOptionsFor(connectionString as string) : undefined,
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
