export interface RuntimeConfig {
  nodeEnv: string;
  authMode: "required" | "optional" | "token";
  adminToken: string;
  sessionSecret?: string;
  databaseUrl?: string;
  allowedOrigins: string[];
  port: number;
}

const TOKEN_MIN = 32;
const SESSION_MIN = 64;
const PLACEHOLDER = /^(replace-with|change-me|your[-_ ]|example)/i;

function validSecret(name: string, value: string | undefined, min: number, required: boolean, errors: string[]): string | undefined {
  if (!value?.trim()) {
    if (required) errors.push(`${name} is required${name === "VETFLOW_ADMIN_TOKEN" ? " in every environment" : " in production"}.`);
    return undefined;
  }
  if (value.length < min) errors.push(`${name} must be at least ${min} characters; generate it with npm run operator:bootstrap.`);
  if (!/^[\x21-\x7e]+$/.test(value)) errors.push(`${name} must contain visible ASCII characters only, with no whitespace.`);
  if (PLACEHOLDER.test(value)) errors.push(`${name} still contains a placeholder value; generate a unique secret before startup.`);
  return value;
}

function normalizeOrigins(raw: string | undefined, production: boolean, errors: string[]): string[] {
  if (!raw?.trim()) return [];
  const origins: string[] = [];
  for (const entry of raw.split(",").map((item) => item.trim()).filter(Boolean)) {
    try {
      const url = new URL(entry);
      if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
        errors.push(`CLIENT_URL entries must be origins only (scheme + host + optional port): ${entry}`);
        continue;
      }
      if (url.protocol !== "https:" && !(url.protocol === "http:" && !production && ["localhost", "127.0.0.1"].includes(url.hostname))) {
        errors.push(`CLIENT_URL must use HTTPS in production: ${entry}`);
        continue;
      }
      origins.push(url.origin);
    } catch {
      errors.push(`CLIENT_URL contains an invalid origin: ${entry}`);
    }
  }
  return [...new Set(origins)];
}

export function loadRuntimeConfig(env: NodeJS.ProcessEnv = process.env): RuntimeConfig {
  const errors: string[] = [];
  const nodeEnv = env.NODE_ENV || "development";
  const production = nodeEnv === "production";
  const rawAuthMode = (env.AUTH_MODE || "required").trim().toLowerCase();
  const authMode = rawAuthMode === "required" || rawAuthMode === "optional" || rawAuthMode === "token" ? rawAuthMode : undefined;
  if (!authMode) errors.push("AUTH_MODE must be required, optional, or token (the default is required).");
  const adminToken = validSecret("VETFLOW_ADMIN_TOKEN", env.VETFLOW_ADMIN_TOKEN, TOKEN_MIN, authMode === "token", errors) ?? "";
  if (authMode !== "token" && env.VETFLOW_ADMIN_TOKEN?.trim()) {
    errors.push("VETFLOW_ADMIN_TOKEN is accepted only when AUTH_MODE=token; remove it or explicitly select token mode.");
  }
  const sessionSecret = validSecret("SESSION_SECRET", env.SESSION_SECRET, SESSION_MIN, production, errors);

  let databaseUrl = env.DATABASE_URL?.trim() || undefined;
  if (!databaseUrl && production) errors.push("DATABASE_URL is required in production; volatile in-memory storage is not permitted.");
  if (!databaseUrl && authMode === "required") errors.push("DATABASE_URL is required when AUTH_MODE=required because operator accounts and sessions must be persistent.");
  if (databaseUrl) {
    try {
      const url = new URL(databaseUrl);
      if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || !url.pathname.replace(/^\//, "")) {
        errors.push("DATABASE_URL must be a PostgreSQL connection URL with a host and database name.");
      }
    } catch {
      errors.push("DATABASE_URL is not a valid PostgreSQL connection URL.");
    }
  }

  const allowedOrigins = normalizeOrigins(env.CLIENT_URL, production, errors);
  const twilioValues = [env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN, env.TWILIO_WHATSAPP_FROM].map((value) => value?.trim() || "");
  if (twilioValues.some(Boolean) && !twilioValues.every(Boolean)) {
    errors.push("Twilio is optional, but TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_WHATSAPP_FROM must be set together.");
  }
  if (twilioValues.every(Boolean)) {
    if (!/^AC[0-9a-f]{32}$/i.test(twilioValues[0])) errors.push("TWILIO_ACCOUNT_SID must be a Twilio account SID (AC followed by 32 hexadecimal characters).");
    if (twilioValues[1].length < 20) errors.push("TWILIO_AUTH_TOKEN appears too short; use the token issued by Twilio.");
    if (!/^whatsapp:\+[1-9]\d{7,14}$/.test(twilioValues[2])) errors.push("TWILIO_WHATSAPP_FROM must use the provider-approved format whatsapp:+<E.164 number>.");
  }

  const clinicName = env.VETFLOW_CLINIC_NAME?.trim();
  if (clinicName && clinicName.length > 120) errors.push("VETFLOW_CLINIC_NAME must be 120 characters or fewer.");
  if (env.VETFLOW_MESSAGE_LANG && !["URDU_SCRIPT", "ROMAN_URDU", "ENGLISH"].includes(env.VETFLOW_MESSAGE_LANG)) {
    errors.push("VETFLOW_MESSAGE_LANG must be URDU_SCRIPT, ROMAN_URDU, or ENGLISH.");
  }
  if (env.AMR_WINDOW_DAYS) {
    const days = Number(env.AMR_WINDOW_DAYS);
    if (!Number.isInteger(days) || days < 1 || days > 365) errors.push("AMR_WINDOW_DAYS must be an integer from 1 to 365.");
  }
  const port = env.PORT ? Number(env.PORT) : 5000;
  if (!Number.isInteger(port) || port < 1 || port > 65535) errors.push("PORT must be an integer from 1 to 65535.");

  if (errors.length) throw new Error(`Invalid VetFlow environment configuration:\n- ${errors.join("\n- ")}`);
  return { nodeEnv, authMode: authMode || "required", adminToken, sessionSecret, databaseUrl, allowedOrigins, port };
}
