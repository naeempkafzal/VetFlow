import { pool } from "./db";
import { hashPassword, verifyPassword } from "./passwords.mjs";

export const OPERATOR_ROLES = ["admin", "veterinarian", "reception", "billing", "inventory", "read_only"] as const;
export type OperatorRole = typeof OPERATOR_ROLES[number];

export interface OperatorIdentity {
  id: number;
  username: string;
  displayName: string;
  role: OperatorRole;
  sessionVersion: number;
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function isOperatorRole(value: unknown): value is OperatorRole {
  return typeof value === "string" && (OPERATOR_ROLES as readonly string[]).includes(value);
}

export async function countActiveOperators(): Promise<number> {
  if (!pool) throw new Error("PostgreSQL account storage is unavailable.");
  const result = await pool.query("SELECT COUNT(*)::int AS count FROM app_users WHERE is_active = TRUE");
  return result.rows[0].count as number;
}

export async function authenticateOperator(username: unknown, password: unknown): Promise<OperatorIdentity | null> {
  if (!pool) throw new Error("PostgreSQL account storage is unavailable.");
  const normalized = typeof username === "string" && username.length <= 254 ? normalizeUsername(username) : "";
  const safePassword = typeof password === "string" && Buffer.byteLength(password, "utf8") <= 1024 ? password : "";
  const result = await pool.query(
    "SELECT id, username, display_name, role, password_hash, session_version, is_active FROM app_users WHERE username = $1 LIMIT 1",
    [normalized],
  );
  const row = result.rows[0];
  const valid = await verifyPassword(safePassword, row?.password_hash);
  if (!row || !row.is_active || !valid || !isOperatorRole(row.role)) return null;

  const updated = await pool.query(
    `UPDATE app_users SET last_login_at = NOW()
     WHERE id = $1 AND is_active = TRUE AND session_version = $2
     RETURNING id, username, display_name, role, session_version`,
    [row.id, row.session_version],
  );
  const current = updated.rows[0];
  if (!current || !isOperatorRole(current.role)) return null;
  return {
    id: current.id,
    username: current.username,
    displayName: current.display_name,
    role: current.role,
    sessionVersion: current.session_version,
  };
}

export async function getCurrentOperator(id: unknown, sessionVersion: unknown): Promise<OperatorIdentity | null> {
  if (!pool || !Number.isInteger(id) || !Number.isInteger(sessionVersion)) return null;
  const result = await pool.query(
    `SELECT id, username, display_name, role, session_version
     FROM app_users
     WHERE id = $1 AND is_active = TRUE AND session_version = $2
     LIMIT 1`,
    [id, sessionVersion],
  );
  const row = result.rows[0];
  if (!row || !isOperatorRole(row.role)) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    sessionVersion: row.session_version,
  };
}

export async function createOperator(input: {
  username: string;
  displayName: string;
  role: OperatorRole;
  password: string;
}): Promise<void> {
  if (!pool) throw new Error("DATABASE_URL must point to PostgreSQL to manage operator accounts.");
  const username = normalizeUsername(input.username);
  const displayName = input.displayName.trim();
  if (!/^[a-z0-9._@+-]{3,254}$/.test(username)) throw new Error("Username must be 3-254 letters/digits or . _ @ + - characters.");
  if (!displayName || displayName.length > 100) throw new Error("Display name must contain 1-100 characters.");
  if (!isOperatorRole(input.role)) throw new Error(`Role must be one of: ${OPERATOR_ROLES.join(", ")}.`);
  const passwordHash = await hashPassword(input.password);
  await pool.query(
    `INSERT INTO app_users (username, display_name, role, password_hash)
     VALUES ($1, $2, $3, $4)`,
    [username, displayName, input.role, passwordHash],
  );
}
