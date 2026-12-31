/**
 * Applies the PostgreSQL schema to the configured database.
 *
 * Usage: configure DATABASE_URL in a protected .env or secret environment,
 * then run npm run db:init.
 *
 * The schema is idempotent (CREATE TABLE IF NOT EXISTS), so this is safe to
 * run repeatedly. Also runs automatically on app boot when the database is
 * reachable but empty.
 */
import "dotenv/config";
import { Pool } from "pg";
import { SCHEMA_SQL } from "./schema-sql";

async function initDb() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString || !/^postgres(ql)?:\/\//.test(connectionString)) {
    console.error(
      "❌ DATABASE_URL must be a PostgreSQL connection string. Configure it in a protected .env or secret environment before running npm run db:init.",
    );
    process.exit(1);
  }

  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  try {
    console.log("🗄️  Applying schema…");
    await pool.query(SCHEMA_SQL);

    const { rows } = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    console.log("✅ Schema initialized. Tables present:");
    for (const row of rows) console.log(`   - ${row.table_name}`);
  } catch (err) {
    console.error("❌ Failed to initialize schema:", err);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

initDb();
