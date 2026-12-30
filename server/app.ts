import express, { Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import compression from "compression";
import cors from "cors";
import { registerRoutes } from "./routes";
import { initStorage, storageMode } from "./storage";
import { pool } from "./db";

/**
 * Builds the Express application (middleware + API routes + error handler).
 *
 * This module has no side effects (no listen, no intervals) so it can be
 * reused both by the standalone server (server/index.ts) and by the
 * Vercel serverless handler (api/index.ts).
 *
 * @param options.compression  enable gzip response compression (long-running
 *                             server only; skipped on serverless platforms)
 */
export async function createApp(options: { compression?: boolean } = {}) {
  // Select the storage implementation (PostgreSQL or in-memory) before any
  // route can serve a request.
  await initStorage();

  const app = express();

  // Trust the proxy in managed hosting (Vercel, Render, Replit, ...) so
  // secure cookies work behind their TLS-terminating proxies.
  app.set("trust proxy", 1);

  // --- Middleware ---
  if (options.compression) {
    app.use(compression());
  }
  app.use(
    cors({
      origin: process.env.CLIENT_URL || "*",
      credentials: true,
    }),
  );
  // 12mb so visit attachments (lab reports / X-rays as data URLs) upload fine
  app.use(express.json({ limit: "12mb" }));
  app.use(express.urlencoded({ extended: false }));

  // --- Sessions ---
  // PostgreSQL-backed when a database is configured, otherwise in-memory.
  const sessionOptions: session.SessionOptions = {
    secret: process.env.SESSION_SECRET || "change_this_secret_in_prod",
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 30 * 24 * 60 * 60 * 1000,
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      sameSite: "lax",
    },
  };
  if (storageMode === "postgres" && pool) {
    const PgSession = connectPgSimple(session);
    sessionOptions.store = new PgSession({ pool, createTableIfMissing: true });
  }
  app.use(session(sessionOptions));

  // --- Request logging ---
  app.use((req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    const path = req.path;
    res.on("finish", () => {
      if (path.startsWith("/api")) {
        console.log(`${req.method} ${path} ${res.statusCode} in ${Date.now() - start}ms`);
      }
    });
    next();
  });

  // --- API routes ---
  await registerRoutes(app);

  // --- Global error handler ---
  app.use((err: Error & { status?: number; statusCode?: number }, _req: Request, res: Response, _next: NextFunction) => {
    console.error("SERVER ERROR:", err);
    const status = err.status || err.statusCode || 500;
    const message = status === 500 ? "Internal Server Error" : err.message;
    res.status(status).json({ error: message });
  });

  return app;
}
