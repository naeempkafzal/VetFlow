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
 * NOTE: dotenv/config is a no-op on Vercel (env vars are injected by the
 * platform); it is here so local `vercel dev` picks up a local .env file.
 */
import "dotenv/config";
import { createApp } from "./app";

const ready = createApp();

export default async function handler(req: any, res: any) {
  const app = await ready;
  app(req, res);
}
