import "dotenv/config";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { libpqEnvironment } from "./postgres-env.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const url = process.env.DATABASE_URL?.trim();
if (!url || !/^postgres(ql)?:\/\//i.test(url)) throw new Error("Set DATABASE_URL to the PostgreSQL source database; no backup was started.");
const argIndex = process.argv.indexOf("--out-dir");
const outDir = path.resolve(argIndex >= 0 ? process.argv[argIndex + 1] : process.env.VETFLOW_BACKUP_DIR || path.join(root, "backups"));
if (!outDir || outDir === root || outDir === path.dirname(root)) throw new Error("Refusing an unsafe backup directory.");
fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
fs.chmodSync(outDir, 0o700);

const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
const base = `vetflow-${timestamp}-${process.pid}.dump`;
const finalPath = path.join(outDir, base);
const partialPath = `${finalPath}.partial`;
const checksumPath = `${finalPath}.sha256`;
try {
  run("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", "--file", partialPath], libpqEnvironment(url));
  fs.chmodSync(partialPath, 0o600);
  const digest = createHash("sha256").update(fs.readFileSync(partialPath)).digest("hex");
  fs.renameSync(partialPath, finalPath);
  fs.writeFileSync(checksumPath, `${digest}  ${base}\n`, { mode: 0o600, flag: "wx" });
  console.log(`Backup created: ${finalPath}`);
  console.log(`SHA-256 sidecar: ${checksumPath}`);
  console.log(`Bytes: ${fs.statSync(finalPath).size}`);
} catch (error) {
  try { fs.rmSync(partialPath, { force: true }); } catch { /* cleanup */ }
  throw error;
}

function run(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, { cwd: root, env: { ...process.env, ...extraEnv }, encoding: "utf8" });
  if (result.error) throw new Error(`${command} could not start: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${command} exited ${result.status}: ${(result.stderr || result.stdout || "no diagnostic").trim()}`);
}
