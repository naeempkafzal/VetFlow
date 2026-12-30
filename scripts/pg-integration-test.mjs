/**
 * VetFlow PostgreSQL integration test.
 *
 * Boots a real (embedded) PostgreSQL server, starts the VetFlow app against
 * it and runs the full API test suite — verifying the whole production path:
 * connection probing, automatic schema creation on a fresh database, and
 * every endpoint backed by PostgreSQL storage.
 *
 * Requires the embedded-postgres package (not a default dependency):
 *   npm i -D embedded-postgres
 *   npm run test:pg
 *
 * The script runs the suite twice against the same database to prove the
 * schema initialization is idempotent.
 */

import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PG_PORT = 5433;
const PG_USER = "postgres";
const PG_PASSWORD = "testpw";
const DB_NAME = "vetflow_test";
const APP_PORT = 5001;
const DB_URL = `postgres://${PG_USER}:${PG_PASSWORD}@localhost:${PG_PORT}/${DB_NAME}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");

  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vetflow-pg-"));
  console.log("🚀 Starting embedded PostgreSQL…");
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: PG_USER,
    password: PG_PASSWORD,
    port: PG_PORT,
    persistent: false,
  });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase(DB_NAME);
  console.log("✅ Embedded PostgreSQL running on port " + PG_PORT);

  const env = {
    ...process.env,
    DATABASE_URL: DB_URL,
    PORT: String(APP_PORT),
    NODE_ENV: "production",
  };

  let failures = 0;

  // --- Round 1: fresh database (exercises automatic schema creation) ---
  console.log("\n━━━ Round 1: fresh database (auto schema creation) ━━━");
  let server = spawnApp(env);
  try {
    await waitForHealth(APP_PORT);
    const round1 = await runApiTests(APP_PORT, "round 1");
    failures += round1;
  } finally {
    server.kill("SIGTERM");
    await waitExit(server);
  }

  // --- Round 2: existing schema (idempotency) ---
  console.log("\n━━━ Round 2: existing database (schema idempotency) ━━━");
  server = spawnApp(env);
  try {
    await waitForHealth(APP_PORT);
    const round2 = await runApiTests(APP_PORT, "round 2");
    failures += round2;
  } finally {
    server.kill("SIGTERM");
    await waitExit(server);
  }

  console.log("\n🧹 Stopping embedded PostgreSQL…");
  await pg.stop();
  try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp dir cleanup */ }

  if (failures > 0) {
    console.log(`\n❌ PostgreSQL integration test: ${failures} failing run(s).`);
    process.exit(1);
  }
  console.log("\n✅ PostgreSQL integration test passed on both rounds.");
}

function spawnApp(env) {
  const server = spawn("npx", ["tsx", "server/index.ts"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (d) => process.stdout.write("   │ " + d.toString().replace(/\n/g, "\n   │ ")));
  server.stderr.on("data", (d) => process.stderr.write("   ‖ " + d.toString().replace(/\n/g, "\n   ‖ ")));
  return server;
}

async function waitExit(proc) {
  if (proc.exitCode != null) return;
  await new Promise((resolve) => {
    proc.once("exit", resolve);
    setTimeout(resolve, 5000);
  });
}

async function waitForHealth(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://localhost:${port}/api/health`);
      if (res.ok) {
        const data = await res.json();
        if (data.mode !== "postgres") {
          throw new Error(`expected postgres mode, got ${data.mode}`);
        }
        return;
      }
    } catch (err) {
      if (String(err).includes("expected postgres mode")) throw err;
    }
    await sleep(500);
  }
  throw new Error("App did not become healthy in postgres mode");
}

async function runApiTests(port, label) {
  const base = `http://localhost:${port}`;
  // api-test.mjs auto-adapts: in postgres mode there are no seeded
  // vaccinations, so it exercises the due-soon flow instead.
  console.log(`   (${label}) running API suite…`);
  const result = execSync(`node scripts/api-test.mjs ${base}`, {
    cwd: ROOT,
    encoding: "utf8",
  });
  process.stdout.write(result);
  return /0 failed/.test(result) ? 0 : 1;
}

main().catch((err) => {
  console.error("PostgreSQL integration test crashed:", err);
  process.exit(1);
});
