/*
 * VetFlow PostgreSQL integration test.
 *
 * Boots embedded PostgreSQL, runs the full API suite against a fresh database,
 * then repeats against the same schema to verify initialization idempotency.
 */

import { spawn, execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { hashPassword } from "../server/passwords.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PG_PORT = 5433;
const PG_USER = "postgres";
const PG_PASSWORD = randomBytes(24).toString("hex");
const DB_NAME = "vetflow_test";
const APP_PORT = 5001;
const DB_URL = `postgres://${PG_USER}:${PG_PASSWORD}@localhost:${PG_PORT}/${DB_NAME}`;
const ADMIN_TOKEN = randomBytes(32).toString("hex");
const SESSION_SECRET = randomBytes(48).toString("hex");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "vetflow-pg-"));
  console.log("Starting embedded PostgreSQL…");
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: PG_USER,
    password: PG_PASSWORD,
    port: PG_PORT,
    persistent: false,
  });

  let pgStarted = false;
  let server;
  try {
    await pg.initialise();
    await pg.start();
    pgStarted = true;
    await pg.createDatabase(DB_NAME);
    console.log(`Embedded PostgreSQL running on port ${PG_PORT}`);

    const env = {
      ...process.env,
      DATABASE_URL: DB_URL,
      PORT: String(APP_PORT),
      NODE_ENV: "production",
      AUTH_MODE: "token",
      VETFLOW_ADMIN_TOKEN: ADMIN_TOKEN,
      SESSION_SECRET,
    };

    console.log("\n━━━ Round 1: fresh database (automatic schema creation) ━━━");
    server = spawnApp(env);
    try {
      await waitForHealth(APP_PORT);
      await runApiTests(APP_PORT, "round 1");
    } finally {
      await stopApp(server);
      server = undefined;
    }

    console.log("\n━━━ Round 2: existing schema (idempotency) ━━━");
    server = spawnApp(env);
    try {
      await waitForHealth(APP_PORT);
      await runApiTests(APP_PORT, "round 2");
    } finally {
      await stopApp(server);
      server = undefined;
    }

    const accountPool = new Pool({ connectionString: DB_URL });
    try {
      const accountPassword = randomBytes(32).toString("base64url");
      const passwordHash = await hashPassword(accountPassword);
      await accountPool.query(
        "INSERT INTO app_users (username, display_name, role, password_hash) VALUES ($1, $2, $3, $4)",
        ["auth.test@example.invalid", "Auth Test Operator", "admin", passwordHash],
      );

      const requiredEnv = { ...env, AUTH_MODE: "required" };
      delete requiredEnv.VETFLOW_ADMIN_TOKEN;
      console.log("\n━━━ Individual account auth: required mode ━━━");
      server = spawnApp(requiredEnv);
      try {
        await waitForHealth(APP_PORT);
        await runAccountAuthTests(APP_PORT, "required", accountPassword);
        await runOperatorManagementTests(APP_PORT);
      } finally {
        await stopApp(server);
        server = undefined;
      }

      console.log("\n━━━ Individual account auth: optional mode ━━━");
      const optionalEnv = { ...env, AUTH_MODE: "optional" };
      delete optionalEnv.VETFLOW_ADMIN_TOKEN;
      server = spawnApp(optionalEnv);
      try {
        await waitForHealth(APP_PORT);
        await runAccountAuthTests(APP_PORT, "optional", accountPassword);
      } finally {
        await stopApp(server);
        server = undefined;
      }
    } finally {
      await accountPool.end();
    }

    console.log("\nPostgreSQL integration test passed in token, account-required and account-optional modes.");
  } finally {
    if (server) await stopApp(server);
    if (pgStarted) await pg.stop();
    try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* temp directory cleanup */ }
  }
}

function spawnApp(env) {
  const server = spawn("npx", ["tsx", "server/index.ts"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  server.stdout.on("data", (d) => process.stdout.write("   │ " + d.toString().replace(/\n/g, "\n   │ ")));
  server.stderr.on("data", (d) => process.stderr.write("   ‖ " + d.toString().replace(/\n/g, "\n   ‖ ")));
  return server;
}

async function stopApp(proc) {
  try { process.kill(-proc.pid, "SIGTERM"); } catch { proc.kill("SIGTERM"); }
  await waitExit(proc);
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
        if (data.mode !== "postgres") throw new Error(`expected postgres mode, got ${data.mode}`);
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
  console.log(`   (${label}) running API suite…`);
  const result = execSync(`node scripts/api-test.mjs ${base}`, {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, AUTH_MODE: "token", VETFLOW_ADMIN_TOKEN: ADMIN_TOKEN },
  });
  process.stdout.write(result);
  if (!/0 failed/.test(result)) throw new Error(`API test summary missing successful zero-failure result (${label}).`);
}

function runAccountAuthTests(port, mode, password) {
  const result = execSync("node scripts/auth-account-test.mjs", {
    cwd: ROOT,
    encoding: "utf8",
    env: {
      ...process.env,
      AUTH_TEST_BASE_URL: `http://localhost:${port}`,
      AUTH_TEST_EXPECTED_MODE: mode,
      AUTH_TEST_PASSWORD: password,
    },
  });
  process.stdout.write(result);
  if (!/0 failed/.test(result)) throw new Error(`Account auth test summary missing successful zero-failure result (${mode}).`);
}

async function runOperatorManagementTests(port) {
  let passed = 0;
  let failed = 0;
  const check = (name, ok) => {
    if (ok) { passed++; console.log(`  PASS ${name}`); }
    else { failed++; console.error(`  FAIL ${name}`); }
  };
  const username = `billing-${randomBytes(4).toString("hex")}@example.invalid`;
  const initialPassword = randomBytes(32).toString("base64url");
  const resetPassword = randomBytes(32).toString("base64url");
  const loginHeaders = { "Content-Type": "application/json", "X-Forwarded-Proto": "https" };
  const runCli = (action, values = {}) => execSync(`node scripts/operator-users.mjs ${action}`, {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: DB_URL, ...values },
  });
  const login = (password) => fetch(`http://localhost:${port}/api/auth/login`, {
    method: "POST",
    headers: loginHeaders,
    body: JSON.stringify({ username, password }),
  });

  runCli("create", {
    VETFLOW_OPERATOR_USERNAME: username,
    VETFLOW_OPERATOR_DISPLAY_NAME: "Billing Test Operator",
    VETFLOW_OPERATOR_ROLE: "billing",
    VETFLOW_OPERATOR_PASSWORD: initialPassword,
    VETFLOW_OPERATOR_PASSWORD_CONFIRM: initialPassword,
  });
  const listed = runCli("list");
  check("operator CLI creates and lists a billing-labelled account", listed.includes(`${username}\tbilling\tactive`));

  const createdLogin = await login(initialPassword);
  const createdBody = await createdLogin.json().catch(() => ({}));
  const createdCookie = (createdLogin.headers.get("set-cookie") || "").split(";")[0];
  check("new individual account can authenticate with its role label", createdLogin.status === 200 && createdBody.operator?.role === "billing");

  runCli("reset", {
    VETFLOW_OPERATOR_USERNAME: username,
    VETFLOW_OPERATOR_PASSWORD: resetPassword,
    VETFLOW_OPERATOR_PASSWORD_CONFIRM: resetPassword,
  });
  const revoked = await fetch(`http://localhost:${port}/api/records`, { headers: { Cookie: createdCookie } });
  check("password reset invalidates the account's existing session", revoked.status === 401);
  const oldPassword = await login(initialPassword);
  check("password reset rejects the former credential", oldPassword.status === 401);
  const resetLogin = await login(resetPassword);
  const resetCookie = (resetLogin.headers.get("set-cookie") || "").split(";")[0];
  check("password reset accepts the new credential", resetLogin.status === 200);

  runCli("disable", { VETFLOW_OPERATOR_USERNAME: username });
  const disabledSession = await fetch(`http://localhost:${port}/api/records`, { headers: { Cookie: resetCookie } });
  const disabledLogin = await login(resetPassword);
  check("disable invalidates prior session and blocks future login", disabledSession.status === 401 && disabledLogin.status === 401);
  check("operator list shows disabled status", runCli("list").includes(`${username}\tbilling\tdisabled`));

  console.log(`RESULT: ${passed} passed, ${failed} failed`);
  if (failed) throw new Error("Operator lifecycle assertions failed.");
}

main().catch((err) => {
  console.error("PostgreSQL integration test failed:", err);
  process.exit(1);
});
