/**
 * Vercel serverless entry source.
 *
 * Bundled by `scripts/build-vercel-api.mjs` into `api/index.js` — a
 * self-contained ESM bundle — during the Vercel build (see vercel.json
 * buildCommand). Shipping a bundle is required: Vercel executes the
 * function with strict Node ESM resolution, which supports neither the
 * extensionless relative imports nor the `@shared/*` tsconfig aliases used
 * throughout the server graph, so per-file transpiled sources fail with
 * ERR_MODULE_NOT_FOUND under /var/task.
 *
 * Vercel rewrites /api/(.*) to this function while preserving the original
 * request URL, so the Express app below can route /api/... normally.
 * The SPA itself is served by Vercel from the dist/ build output.
 *
 * Startup failures (unreachable database, missing operator account for
 * AUTH_MODE=required, invalid configuration) must NOT surface as Vercel's
 * empty FUNCTION_INVOCATION_FAILED body: every failure is answered with a
 * JSON 503 carrying the exact reason, logged to stderr for the Vercel
 * Runtime Logs, and RETRIED on the next request — so e.g. provisioning the
 * first operator against the database revives the running deployment
 * without a redeploy.
 *
 * NOTE: dotenv/config is a no-op on Vercel (env vars are injected by the
 * platform); it is here so local `vercel dev` picks up a local .env file.
 */
import "dotenv/config";
import { createApp } from "./app";

type VetFlowApp = Awaited<ReturnType<typeof createApp>>;

let bootPromise: Promise<VetFlowApp> | null = null;
let loggedInitFailure = false;

/**
 * Boots the Express app once per lambda isolate. On failure the cached
 * promise is cleared so the NEXT request retries — the deployment recovers
 * on its own once the underlying cause (connectivity, operator account,
 * configuration) is fixed.
 */
function boot(): Promise<VetFlowApp> {
  if (!bootPromise) {
    bootPromise = createApp().catch((error: unknown) => {
      bootPromise = null; // allow a retry on the next request
      throw error;
    });
  }
  return bootPromise;
}

/** Redacts the raw DATABASE_URL (if it ever appears) and caps the length. */
function describeError(error: unknown): string {
  let text = String((error as Error)?.message ?? error ?? "unknown error");
  const url = process.env.DATABASE_URL;
  if (url) text = text.split(url).join("[redacted]");
  return text.slice(0, 600);
}

function respondJson(res: any, statusCode: number, body: unknown) {
  if (res.headersSent) return;
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

export default async function handler(req: any, res: any) {
  let app: VetFlowApp;
  try {
    app = await boot();
  } catch (error) {
    const detail = describeError(error);
    if (!loggedInitFailure) {
      loggedInitFailure = true;
      console.error("VetFlow serverless startup FAILED (will retry on the next request):", detail);
    } else {
      console.error("VetFlow startup still failing:", detail.slice(0, 200));
    }
    respondJson(res, 503, {
      // The sign-in form surfaces only `error`, so the actionable reason
      // (e.g. "no active operator account — run operator:create") rides in
      // it; `detail` is the same text for programmatic consumers.
      error: `VetFlow is not available: ${detail}`,
      detail,
    });
    return;
  }
  try {
    app(req, res);
  } catch (error) {
    // Express normally contains its own errors; this only catches a
    // synchronous fault in the handler wiring itself.
    respondJson(res, 500, { error: "Internal Server Error" });
    console.error("VetFlow request handler fault:", describeError(error));
  }
}
