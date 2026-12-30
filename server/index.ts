/**
 * Standalone server entry point.
 *
 * IMPORTANT: `import "dotenv/config"` must run before any module that reads
 * process.env (e.g. server/db.ts reads DATABASE_URL at load time). Because
 * ESM evaluates all static imports before the importing module's body, the
 * dotenv preload has to live in its own module — this file is that thin
 * entry; the actual startup lives in server/startup.ts.
 */
import "dotenv/config";
import "./startup";
