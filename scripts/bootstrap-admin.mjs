import "dotenv/config";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env");
const templatePath = path.join(root, ".env.example");
const mode = process.argv[2];

if (!["--write", "--rotate"].includes(mode)) {
  console.error("Usage: node scripts/bootstrap-admin.mjs --write | --rotate");
  process.exit(2);
}
if (!fs.existsSync(templatePath)) throw new Error(".env.example is missing; refusing to create an incomplete environment file.");
if (mode === "--write" && fs.existsSync(envPath)) throw new Error(".env already exists. Use --rotate to replace only the admin/session secrets.");
if (mode === "--rotate" && !fs.existsSync(envPath)) throw new Error(".env does not exist. Run --write for first-time local bootstrap.");

const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
if (mode === "--write") {
  let content = fs.readFileSync(templatePath, "utf8");
  const authMode = process.env.AUTH_MODE?.trim() || getValue(content, "AUTH_MODE") || "required";
  if (!["required", "optional", "token"].includes(authMode)) {
    throw new Error("AUTH_MODE must be required, optional, or token; no secrets were written.");
  }
  content = setValue(content, "AUTH_MODE", authMode);
  if (authMode === "token") content = setValue(content, "VETFLOW_ADMIN_TOKEN", randomBytes(32).toString("hex"));
  content = setValue(content, "SESSION_SECRET", randomBytes(48).toString("hex"));
  writeProtected(envPath, content);
  console.log(`Created .env for AUTH_MODE=${authMode} with a unique 384-bit session secret (mode 0600). Values were not printed.`);
  if (authMode === "token") console.log("Generated the explicitly requested shared-token credential; individual accounts are not used in token mode.");
  else console.log("No shared token was generated. For AUTH_MODE=required, provision an operator account after configuring PostgreSQL.");
  console.log("Set DATABASE_URL for production, keep .env out of Git, and transfer values into the host secret manager manually.");
} else {
  const oldContent = fs.readFileSync(envPath, "utf8");
  const backupPath = `${envPath}.backup-${timestamp}`;
  writeProtected(backupPath, oldContent);
  const authMode = getValue(oldContent, "AUTH_MODE") || "required";
  let content = oldContent;
  if (authMode === "token") content = setValue(content, "VETFLOW_ADMIN_TOKEN", randomBytes(32).toString("hex"));
  content = setValue(content, "SESSION_SECRET", randomBytes(48).toString("hex"));
  writeProtected(envPath, content);
  console.log(`Rotated the local session secret${authMode === "token" ? " and shared admin token" : ""}; prior .env saved as ${path.basename(backupPath)} (mode 0600). Values were not printed.`);
  console.log("Update the production secret manager separately, deploy, then clear the PostgreSQL session table to revoke existing sessions.");
}

function setValue(source, key, value) {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escapedKey}=.*$`, "gm");
  const matches = source.match(pattern) ?? [];
  if (matches.length !== 1) throw new Error(`Expected exactly one ${key}= entry; found ${matches.length}. No secrets were written.`);
  return source.replace(pattern, `${key}=${value}`);
}

function getValue(source, key) {
  const match = source.match(new RegExp(`^${key}=(.*)$`, "m"));
  return match?.[1]?.trim();
}

function writeProtected(file, content) {
  const descriptor = fs.openSync(file, "w", 0o600);
  try {
    fs.writeFileSync(descriptor, content, "utf8");
    fs.fsyncSync(descriptor);
  } finally {
    fs.closeSync(descriptor);
  }
  fs.chmodSync(file, 0o600);
}
