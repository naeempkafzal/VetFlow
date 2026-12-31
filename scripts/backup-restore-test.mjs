import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const version = spawnSync("pg_dump", ["--version"], { encoding: "utf8" });
if (version.status !== 0) throw new Error("pg_dump is required for this integration test.");
const major = Number(version.stdout.match(/PostgreSQL\) (\d+)/)?.[1]);
const binDir = `/usr/lib/postgresql/${major}/bin`;
const initdb = path.join(binDir, "initdb");
const pgCtl = path.join(binDir, "pg_ctl");
if (!Number.isInteger(major) || !fs.existsSync(initdb) || !fs.existsSync(pgCtl)) {
  throw new Error(`A local PostgreSQL server matching pg_dump ${major} is required. Install the matching postgresql-${major} server package, then rerun.`);
}

const port = 5544;
const password = randomBytes(24).toString("hex");
const user = "postgres";
const sourceDb = "vetflow_backup_test_source";
const targetDb = "vetflow_backup_test_target";
const dsn = (name) => `postgres://${user}:${password}@127.0.0.1:${port}/${name}`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vetflow-backup-"));
fs.chmodSync(dataDir, 0o700);
const backupDir = path.join(dataDir, "backups");
const passwordFile = path.join(dataDir, "test-password");
fs.writeFileSync(passwordFile, `${password}\n`, { mode: 0o600, flag: "wx" });
let serverStarted = false;
let passed = 0;
let failed = 0;

const check = (name, ok, detail = "") => {
  if (ok) { passed++; console.log(`PASS ${name}`); }
  else { failed++; console.error(`FAIL ${name}${detail ? `: ${detail}` : ""}`); }
};

try {
  run(initdb, ["-D", dataDir + "/data", "-U", user, "--auth-local=trust", "--auth-host=scram-sha-256", "--pwfile", passwordFile, "--no-instructions"]);
  run(pgCtl, ["-D", `${dataDir}/data`, "-l", `${dataDir}/postgres.log`, "-o", `-h 127.0.0.1 -p ${port} -k ${dataDir}`, "-w", "start"]);
  serverStarted = true;
  const { Client } = await import("pg");
  const admin = new Client({ connectionString: dsn("postgres") });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${sourceDb}`);
  await admin.query(`CREATE DATABASE ${targetDb}`);
  await admin.end();

  const source = new Client({ connectionString: dsn(sourceDb) });
  await source.connect();
  await source.query("CREATE TABLE public.animals (id integer PRIMARY KEY, name text NOT NULL)");
  await source.query("INSERT INTO public.animals VALUES (1, 'Backup probe')");
  await source.end();

  const backupRun = run("node", ["scripts/db-backup.mjs", "--out-dir", backupDir], { DATABASE_URL: dsn(sourceDb) });
  const match = backupRun.stdout.match(/Backup created: (.+)/);
  const archive = match?.[1];
  check("backup command creates a custom-format archive", Boolean(archive && fs.statSync(archive).size > 0), backupRun.stderr);
  check("backup archive and checksum are permission-restricted", Boolean(archive && (fs.statSync(archive).mode & 0o777) === 0o600 && (fs.statSync(`${archive}.sha256`).mode & 0o777) === 0o600));

  const restoreRun = run("node", ["scripts/db-restore.mjs", "--backup", archive, "--confirm-empty-target"], { VETFLOW_RESTORE_DATABASE_URL: dsn(targetDb) });
  check("empty-target restore completes and verifies VetFlow's core table", restoreRun.stdout.includes("public.animals is present"), restoreRun.stderr);

  const verify = new Client({ connectionString: dsn(targetDb) });
  await verify.connect();
  const row = await verify.query("SELECT name FROM public.animals WHERE id = 1");
  await verify.end();
  check("restored probe row matches source", row.rows[0]?.name === "Backup probe");

  const refused = spawnSync("node", ["scripts/db-restore.mjs", "--backup", archive, "--confirm-empty-target"], { cwd: root, env: { ...process.env, VETFLOW_RESTORE_DATABASE_URL: dsn(targetDb) }, encoding: "utf8" });
  check("repeat restore into non-empty target is refused", refused.status !== 0 && /not empty/.test(refused.stderr));

  const corrupt = `${archive}.corrupt`;
  fs.copyFileSync(archive, corrupt);
  fs.appendFileSync(corrupt, "corrupt");
  fs.copyFileSync(`${archive}.sha256`, `${corrupt}.sha256`);
  const badChecksum = spawnSync("node", ["scripts/db-restore.mjs", "--backup", corrupt, "--confirm-empty-target"], { cwd: root, env: { ...process.env, VETFLOW_RESTORE_DATABASE_URL: dsn(targetDb) }, encoding: "utf8" });
  check("corrupt archive fails checksum before restore", badChecksum.status !== 0 && /SHA-256 check failed/.test(badChecksum.stderr));
} finally {
  if (serverStarted) {
    try { run(pgCtl, ["-D", `${dataDir}/data`, "-m", "fast", "-w", "stop"]); }
    catch (error) { console.error(`Warning: temporary PostgreSQL shutdown failed: ${error.message}`); }
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
}
console.log(`RESULT: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

function run(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, { cwd: root, env: { ...process.env, ...extraEnv }, encoding: "utf8" });
  if (result.error) throw new Error(`${command} could not start: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed: ${result.stderr || result.stdout}`);
  return result;
}
