import "dotenv/config";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { libpqEnvironment } from "./postgres-env.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const backup = valueAfter("--backup");
const target = process.env.VETFLOW_RESTORE_DATABASE_URL?.trim();
if (!backup || !target || !process.argv.includes("--confirm-empty-target")) {
  throw new Error("Usage: set VETFLOW_RESTORE_DATABASE_URL in a protected environment, then run node scripts/db-restore.mjs --backup <file.dump> --confirm-empty-target");
}
if (!/^postgres(ql)?:\/\//i.test(target)) throw new Error("Restore target must be a PostgreSQL URL.");
const backupPath = path.resolve(backup);
const checksumPath = `${backupPath}.sha256`;
if (!fs.statSync(backupPath).isFile() || !fs.existsSync(checksumPath)) throw new Error("Backup archive or SHA-256 sidecar is missing; restore refused.");
const sidecar = fs.readFileSync(checksumPath, "utf8").trim();
const expected = sidecar.match(/^([a-f0-9]{64})\s+/i)?.[1]?.toLowerCase();
const actual = createHash("sha256").update(fs.readFileSync(backupPath)).digest("hex");
if (!expected || actual !== expected) throw new Error("Backup SHA-256 check failed; restore refused.");

if (process.env.DATABASE_URL && sameDatabase(process.env.DATABASE_URL, target)) {
  throw new Error("Restore target matches DATABASE_URL source; refusing a self-restore.");
}
run("pg_restore", ["--list", backupPath]);
const targetEnv = libpqEnvironment(target);
const countResult = run("psql", ["--no-psqlrc", "--tuples-only", "--no-align", "--set", "ON_ERROR_STOP=1", "--command", "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND c.relkind IN ('r','p','v','m','S','f')"], targetEnv);
const objectCount = Number(countResult.stdout.trim());
if (!Number.isFinite(objectCount) || objectCount !== 0) throw new Error(`Target database is not empty (${countResult.stdout.trim() || "count unavailable"} user objects); restore refused.`);

console.log("Checksum valid; archive readable; target has zero user objects. Restoring without --clean or DROP operations.");
run("pg_restore", ["--dbname", targetEnv.PGDATABASE, "--exit-on-error", "--no-owner", "--no-privileges", backupPath], targetEnv);
const probe = run("psql", ["--no-psqlrc", "--tuples-only", "--no-align", "--set", "ON_ERROR_STOP=1", "--command", "SELECT to_regclass('public.animals')"], targetEnv);
if (probe.stdout.trim() !== "animals") throw new Error("Restore completed but required VetFlow table public.animals was not found; inspect target before use.");
console.log("Restore completed and public.animals is present. Run application health/data verification before routing traffic.");

function sameDatabase(a, b) {
  try {
    const first = new URL(a);
    const second = new URL(b);
    return first.protocol === second.protocol && first.hostname === second.hostname && (first.port || "5432") === (second.port || "5432") && first.pathname === second.pathname;
  } catch { return a === b; }
}
function valueAfter(flag) {
  const index = process.argv.indexOf(flag);
  const value = index >= 0 ? process.argv[index + 1] : undefined;
  return value && !value.startsWith("--") ? value : undefined;
}
function run(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, { cwd: root, env: { ...process.env, ...extraEnv }, encoding: "utf8" });
  if (result.error) throw new Error(`${command} could not start: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} exited ${result.status}: ${(result.stderr || result.stdout || "no diagnostic").trim()}`);
  return result;
}
