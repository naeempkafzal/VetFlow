import "dotenv/config";
import { Pool } from "pg";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { hashPassword } from "../server/passwords.mjs";

const action = process.argv[2];
const roles = ["admin", "veterinarian", "reception", "billing", "inventory", "read_only"];
if (!["create", "list", "reset", "disable"].includes(action)) {
  console.error("Usage: npm run operator:create | operator:list | operator:reset | operator:disable");
  process.exit(2);
}

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required; use the protected PostgreSQL connection for this VetFlow environment.");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
const prompt = createInterface({ input, output });

async function secret(name, promptText) {
  const existing = process.env[name];
  if (existing) return existing;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error(`${name} is unset. Use a hidden terminal prompt or provide it through a protected environment variable; never pass a password as a command-line argument.`);
  }
  output.write(promptText);
  input.setRawMode(true);
  input.resume();
  let value = "";
  return new Promise((resolve, reject) => {
    const onData = (chunk) => {
      for (const byte of chunk) {
        if (byte === 3) {
          cleanup();
          reject(new Error("Cancelled."));
          return;
        }
        if (byte === 13 || byte === 10) {
          cleanup();
          output.write("\n");
          resolve(value);
          return;
        }
        if (byte === 127 || byte === 8) value = value.slice(0, -1);
        else if (byte >= 32) value += Buffer.from([byte]).toString("utf8");
      }
    };
    const cleanup = () => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
    };
    input.on("data", onData);
  });
}

async function ask(name, label, fallback = "") {
  if (process.env[name]) return process.env[name].trim();
  if (!input.isTTY) throw new Error(`${name} is required (provide it through a protected environment variable).`);
  const answer = await prompt.question(`${label}${fallback ? ` [${fallback}]` : ""}: `);
  return (answer || fallback).trim();
}

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'veterinarian', 'reception', 'billing', 'inventory', 'read_only')),
      password_hash TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      session_version INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_login_at TIMESTAMPTZ
    )
  `);
  await pool.query("SELECT 1 FROM app_users LIMIT 1");

  if (action === "list") {
    const { rows } = await pool.query("SELECT username, display_name, role, is_active, created_at, last_login_at FROM app_users ORDER BY username");
    if (!rows.length) console.log("No operator accounts.");
    for (const row of rows) {
      console.log(`${row.username}\t${row.role}\t${row.is_active ? "active" : "disabled"}\tlast-login=${row.last_login_at ?? "never"}`);
    }
  } else if (action === "create") {
    const username = await ask("VETFLOW_OPERATOR_USERNAME", "Username (email or operator name)");
    const displayName = await ask("VETFLOW_OPERATOR_DISPLAY_NAME", "Display name");
    const role = await ask("VETFLOW_OPERATOR_ROLE", `Role (${roles.join(" / ")})`, "admin");
    const password = await secret("VETFLOW_OPERATOR_PASSWORD", "New password (hidden): ");
    const confirmation = await secret("VETFLOW_OPERATOR_PASSWORD_CONFIRM", "Confirm password (hidden): ");
    if (password !== confirmation) throw new Error("Passwords did not match.");
    if (!roles.includes(role)) throw new Error(`Role must be one of: ${roles.join(", ")}.`);
    const normalized = username.toLowerCase();
    if (!/^[a-z0-9._@+-]{3,254}$/.test(normalized)) throw new Error("Username must be 3-254 letters/digits or . _ @ + - characters.");
    if (!displayName || displayName.length > 100) throw new Error("Display name must contain 1-100 characters.");
    const existing = await pool.query("SELECT COUNT(*)::int AS count FROM app_users WHERE is_active = TRUE");
    if (existing.rows[0].count === 0 && role !== "admin") throw new Error("The first active account must use the admin role.");
    const hash = await hashPassword(password);
    await pool.query("INSERT INTO app_users (username, display_name, role, password_hash) VALUES ($1, $2, $3, $4)", [normalized, displayName, role, hash]);
    console.log(`Created active ${role} account ${normalized}. Password was not displayed or logged.`);
  } else if (action === "reset") {
    const username = (await ask("VETFLOW_OPERATOR_USERNAME", "Username to reset")).toLowerCase();
    const password = await secret("VETFLOW_OPERATOR_PASSWORD", "New password (hidden): ");
    const confirmation = await secret("VETFLOW_OPERATOR_PASSWORD_CONFIRM", "Confirm password (hidden): ");
    if (password !== confirmation) throw new Error("Passwords did not match.");
    const hash = await hashPassword(password);
    const result = await pool.query(
      "UPDATE app_users SET password_hash = $2, session_version = session_version + 1, updated_at = NOW() WHERE username = $1 AND is_active = TRUE",
      [username, hash],
    );
    if (!result.rowCount) throw new Error("No active account matched that username.");
    console.log(`Password reset for ${username}; all existing sessions for that account are invalidated.`);
  } else {
    const username = (await ask("VETFLOW_OPERATOR_USERNAME", "Username to disable")).toLowerCase();
    const target = await pool.query("SELECT role FROM app_users WHERE username = $1 AND is_active = TRUE", [username]);
    if (!target.rowCount) throw new Error("No active account matched that username.");
    const active = await pool.query("SELECT COUNT(*)::int AS count FROM app_users WHERE is_active = TRUE");
    if (active.rows[0].count <= 1) throw new Error("Cannot disable the last active operator account.");
    if (target.rows[0].role === "admin") {
      const admins = await pool.query("SELECT COUNT(*)::int AS count FROM app_users WHERE is_active = TRUE AND role = 'admin'");
      if (admins.rows[0].count <= 1) throw new Error("Cannot disable the last active account labelled admin.");
    }
    const result = await pool.query(
      "UPDATE app_users SET is_active = FALSE, session_version = session_version + 1, updated_at = NOW() WHERE username = $1 AND is_active = TRUE",
      [username],
    );
    if (!result.rowCount) throw new Error("No active account matched that username.");
    console.log(`Disabled ${username}; existing sessions for that account are invalidated.`);
  }
} finally {
  prompt.close();
  await pool.end();
}
