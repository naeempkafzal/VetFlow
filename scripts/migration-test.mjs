/**
 * VetFlow schema-migration integration test.
 *
 * Simulates a real upgrade: creates a database with the OLD release's schema
 * (extracted from git HEAD), inserts legacy-shaped data, boots the app against
 * it and verifies the idempotent MIGRATION_SQL upgrades it in place — new
 * tables/columns appear, existing data survives, and legacy 'paid' bills keep
 * their PAID status in the recomputed ledger.
 *
 * Usage: node scripts/migration-test.mjs   (needs embedded-postgres installed)
 */

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PG_PORT = 5434;
const APP_PORT = 5002;
const DB_NAME = "vetflow_upgrade_test";
const DB_PASSWORD = randomBytes(24).toString("hex");
const DB_URL = `postgres://postgres:${DB_PASSWORD}@localhost:${PG_PORT}/${DB_NAME}`;
const ADMIN_TOKEN = randomBytes(32).toString("hex");
const SESSION_SECRET = randomBytes(48).toString("hex");
let sessionCookie = "";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let passed = 0;
let failed = 0;
function check(name, condition, extra = "") {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}${extra ? ` — ${extra}` : ""}`);
  }
}

async function json(port, method, path, body) {
  const res = await fetch(`http://localhost:${port}${path}`, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(sessionCookie ? { Cookie: sessionCookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON */
  }
  return { status: res.status, data };
}

/** Schema fixture extracted from verified historical commit 06f1356. */
function oldSchemaSql() {
  return fs.readFileSync(path.join(ROOT, "test/fixtures/legacy-schema-06f1356.sql"), "utf8");
}

async function main() {
  console.log("\n🧪 VetFlow migration test (old schema → in-place upgrade)\n");

  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vetflow-mig-"));
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "postgres",
    password: DB_PASSWORD,
    port: PG_PORT,
    persistent: false,
  });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase(DB_NAME);
  const { Client } = await import("pg");
  const db = new Client({ connectionString: DB_URL });
  await db.connect();

  // --- 1. Build the OLD release's database and fill it with legacy data ---
  console.log("Building the old-release database…");
  await db.query(oldSchemaSql());
  const legacy = await db.query(`
    INSERT INTO animals (name, species, breed, age, owner_name, owner_contact, location)
    VALUES ('Desi Cow', 'cow', 'Sahiwal', 5, 'Legacy Owner', '+1 202 555 0100', 'Test locality')
    RETURNING id;
  `);
  const legacyAnimalId = legacy.rows[0].id;
  await db.query(`
    INSERT INTO billings (visit_id, owner_name, description, total_amount, status)
    VALUES (NULL, 'Legacy Owner', 'Legacy visit fee', 1500.00, 'paid');
  `);
  await db.query(`
    INSERT INTO billings (visit_id, owner_name, description, total_amount, status)
    VALUES (NULL, 'Legacy Owner', 'Legacy unpaid', 700.00, 'unpaid');
  `);
  await db.query(`
    INSERT INTO vaccinations (animal_id, vaccine_name, next_due_date)
    VALUES ($1, 'HS Vaccine', NOW() - INTERVAL '2 days');
  `, [legacyAnimalId]);
  console.log(`  Legacy rows in place (animal #${legacyAnimalId}, paid + unpaid bill, overdue vaccine)`);

  // --- 2. Boot the CURRENT app against the legacy database ---
  console.log("Booting current app against it (migration must run)…");
  const server = spawn("npx", ["tsx", "server/index.ts"], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: DB_URL, PORT: String(APP_PORT), NODE_ENV: "production", AUTH_MODE: "token", VETFLOW_ADMIN_TOKEN: ADMIN_TOKEN, SESSION_SECRET },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  server.stdout.on("data", (d) => process.stdout.write("   │ " + d.toString().replace(/\n/g, "\n   │ ")));
  server.stderr.on("data", (d) => process.stderr.write("   ‖ " + d.toString().replace(/\n/g, "\n   ‖ ")));

  try {
    // Wait for the app in POSTGRES mode (in-memory would mean the migration failed)
    let healthy = false;
    for (let i = 0; i < 40; i++) {
      try {
        const { data } = await json(APP_PORT, "GET", "/api/health");
        if (data?.mode === "postgres") {
          healthy = true;
          break;
        }
        if (data?.mode) throw new Error(`expected postgres mode, got ${data.mode}`);
      } catch (err) {
        if (String(err).includes("expected postgres mode")) throw err;
      }
      await sleep(500);
    }
    if (!healthy) throw new Error("App did not become healthy in postgres mode");

    const loginResponse = await fetch(`http://localhost:${APP_PORT}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-Proto": "https" },
      body: JSON.stringify({ token: ADMIN_TOKEN }),
    });
    const login = await loginResponse.json();
    check("admin token creates an authenticated session", loginResponse.status === 200 && login?.authenticated === true);
    sessionCookie = (loginResponse.headers.get("set-cookie") || "").split(";")[0];
    check("login returns a session cookie", Boolean(sessionCookie));
    const anonymous = await fetch(`http://localhost:${APP_PORT}/api/records`);
    check("protected API rejects anonymous requests", anonymous.status === 401, `status=${anonymous.status}`);

    // --- 3. Verify the upgrade ---
    console.log("\nVerifying the in-place upgrade:");
    const animals = await json(APP_PORT, "GET", "/api/records");
    const legacyAnimal = animals.data.find((a) => a.id === legacyAnimalId);
    check("legacy animal survived the migration", legacyAnimal?.name === "Desi Cow" && legacyAnimal?.ownerName === "Legacy Owner");
    check("legacy animal exposes the new intake fields", legacyAnimal != null && "weight" in legacyAnimal && "priorHistory" in legacyAnimal && "lastVaccineDate" in legacyAnimal);

    const bills = await json(APP_PORT, "GET", "/api/billings");
    const legacyPaid = bills.data.find((b) => b.description === "Legacy visit fee");
    const legacyUnpaid = bills.data.find((b) => b.description === "Legacy unpaid");
    check("legacy PAID bill stays PAID (amount_paid backfilled)", legacyPaid?.status === "paid" && legacyPaid?.amountPaid === "1500.00" && legacyPaid?.balanceDue === "0.00", JSON.stringify({ status: legacyPaid?.status, paid: legacyPaid?.amountPaid }));
    check("legacy UNPAID bill migrates cleanly", legacyUnpaid?.status === "unpaid" && legacyUnpaid?.balanceDue === "700.00");

    const owners = await json(APP_PORT, "GET", "/api/owners");
    check("owners endpoint works on the migrated schema", owners.status === 200 && Array.isArray(owners.data));

    const protocols = await json(APP_PORT, "GET", "/api/vaccinations/protocols");
    check("vaccine protocols seeded on upgrade", protocols.status === 200 && protocols.data?.length >= 5);

    const flags = await json(APP_PORT, "GET", "/api/records/amr-flags");
    check("AMR endpoint works on the migrated schema", flags.status === 200 && Array.isArray(flags.data));

    const monthly = await json(APP_PORT, "GET", "/api/analytics/monthly?months=12");
    check("monthly analytics work on the migrated schema", monthly.status === 200 && monthly.data?.totals != null);
    check("monthly totals include the legacy bills", Math.abs(monthly.data.totals.billed - 2200) < 0.05 && Math.abs(monthly.data.totals.collected - 1500) < 0.05, JSON.stringify(monthly.data?.totals));

    // New write paths work against upgraded data (owner linking by legacy name)
    const visit = await json(APP_PORT, "POST", "/api/visit-records", {
      animalId: legacyAnimalId,
      diagnosis: "Mastitis",
      treatment: "Intramammary antibiotic",
      medications: "Intramammary Oxytetracycline",
    });
    check("new visits can be recorded for a legacy animal", visit.status === 201, `status=${visit.status}`);
    check("single antibiotic visit does not falsely flag AMR", visit.data?.amrWarning == null);
    const visit2 = await json(APP_PORT, "POST", "/api/visit-records", {
      animalId: legacyAnimalId,
      diagnosis: "Recheck",
      treatment: "Continue antibiotics",
      medications: "Penicillin",
    });
    check("second antibiotic visit flags AMR after upgrade", visit2.data?.amrWarning?.flagged === true, JSON.stringify(visit2.data?.amrWarning));

    const newBill = await json(APP_PORT, "POST", "/api/billings", {
      visitId: visit.data.id,
      description: "Mastitis treatment",
      items: [{ description: "Consultation", quantity: 1, unitPrice: 400 }],
    });
    check("new bills link to the legacy owner by name", newBill.status === 201 && newBill.data?.ownerName === "Legacy Owner", JSON.stringify({ status: newBill.status, owner: newBill.data?.ownerName }));
    check("new bill gets a VF-XXXX number", /^VF-\d{4}$/.test(newBill.data?.billNumber ?? ""));

    const vax = await json(APP_PORT, "GET", `/api/vaccinations?animalId=${legacyAnimalId}`);
    check("legacy vaccination rows are readable", vax.status === 200 && vax.data?.some((v) => v.vaccineName === "HS Vaccine"));

    // --- 4. Second boot: MIGRATION_SQL must be a no-op on the upgraded DB ---
    console.log("\nRebooting (migration must be idempotent)…");
    try { process.kill(-server.pid, "SIGTERM"); } catch { /* already gone */ }
    await sleep(1500);
    const server2 = spawn("npx", ["tsx", "server/index.ts"], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: DB_URL, PORT: String(APP_PORT), NODE_ENV: "production", AUTH_MODE: "token", VETFLOW_ADMIN_TOKEN: ADMIN_TOKEN, SESSION_SECRET },
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    });
    server2.stdout.on("data", (d) => process.stdout.write("   │ " + d.toString().replace(/\n/g, "\n   │ ")));
    server2.stderr.on("data", (d) => process.stderr.write("   ‖ " + d.toString().replace(/\n/g, "\n   ‖ ")));
    let healthy2 = false;
    for (let i = 0; i < 40; i++) {
      try {
        const { data } = await json(APP_PORT, "GET", "/api/health");
        if (data?.mode === "postgres") { healthy2 = true; break; }
        if (data?.mode) throw new Error(`expected postgres mode, got ${data.mode}`);
      } catch (err) {
        if (String(err).includes("expected postgres mode")) throw err;
      }
      await sleep(500);
    }
    check("second boot against the upgraded database succeeds", healthy2);
    if (healthy2) {
      const bills2 = await json(APP_PORT, "GET", "/api/billings");
      const paid2 = bills2.data.find((b) => b.description === "Legacy visit fee");
      const newBill2 = bills2.data.find((b) => b.description === "Mastitis treatment");
      check("legacy PAID bill untouched by the re-run", paid2?.status === "paid" && paid2?.amountPaid === "1500.00");
      check("bills created after the upgrade are intact", newBill2?.billNumber != null && newBill2?.totalAmount === "400.00");
      try { process.kill(-server2.pid, "SIGTERM"); } catch { /* already gone */ }
    }
  } finally {
    try { process.kill(-server.pid, "SIGTERM"); } catch { /* already gone */ }
    await sleep(1000);
    await db.end();
    await pg.stop();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp cleanup */ }
  }

  console.log("\n" + "─".repeat(60));
  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
  console.log("Migration test passed ✅ — old installs upgrade in place.");
}

main().catch((err) => {
  console.error("Migration test crashed:", err);
  process.exit(1);
});
