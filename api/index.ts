/**
 * Vercel serverless entry point.
 *
 * Vercel rewrites /api/(.*) to this function while preserving the original
 * request URL, so the Express app below can route /api/... normally.
 * The SPA itself is served by Vercel from the dist/ build output.
 *
 * NOTE: dotenv/config is a no-op on Vercel (env vars are injected by the
 * platform); it is here so local `vercel dev` picks up a local .env file.
 */
import "dotenv/config";
import { createApp } from "../server/app";

const ready = createApp();

export default async function handler(req: any, res: any) {
  const app = await ready;
  app(req, res);
}
