import "dotenv/config";
import { spawnSync } from "node:child_process";
import { loadRuntimeConfig } from "../server/config.ts";

let failures = 0;
try {
  const config = loadRuntimeConfig({ ...process.env, NODE_ENV: "production" });
  console.log("PASS production environment variables satisfy startup validation");
  console.log(`PASS PostgreSQL configured; ${config.allowedOrigins.length} explicit cross-origin allowlist entr${config.allowedOrigins.length === 1 ? "y" : "ies"}`);
} catch (error) {
  failures++;
  console.error(String(error.message || error));
}
for (const executable of ["psql", "pg_dump", "pg_restore", "curl"]) {
  const result = spawnSync("sh", ["-c", `command -v ${executable}`], { encoding: "utf8" });
  if (result.status === 0) console.log(`PASS ${executable}: ${result.stdout.trim()}`);
  else { failures++; console.error(`FAIL missing required deployment utility: ${executable}`); }
}
console.log("MANUAL: run after deploying the build: npm run smoke:deploy");
console.log("MANUAL: confirm a provider-managed daily backup schedule and successful restore drill; this script does not configure hosted infrastructure.");
if (failures) process.exit(1);
