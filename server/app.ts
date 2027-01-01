import express, { Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import compression from "compression";
import cors from "cors";
import { randomBytes } from "node:crypto";
import { registerRoutes } from "./routes";
import { initStorage, storageMode } from "./storage";
import { pool } from "./db";
import { loadRuntimeConfig } from "./config";
import { countActiveOperators } from "./authentication";

/**
 * Builds the Express application (middleware + API routes + error handler).
 *
 * This module has no side effects (no listen, no intervals) so it can be
 * reused both by the standalone server (server/index.ts) and by the
 * Vercel serverless handler (server/vercel.ts, bundled to api/index.js
 * by scripts/build-vercel-api.mjs at deploy time).
 *
 * @param options.compression  enable gzip response compression (long-running
 *                             server only; skipped on serverless platforms)
 */
export async function createApp(options: { compression?: boolean } = {}) {
  const config = loadRuntimeConfig();

  // Select the storage implementation (PostgreSQL or in-memory) before any
  // route can serve a request.
  await initStorage();
  if (config.authMode === "required") {
    if (storageMode !== "postgres" || !pool) {
      throw new Error("AUTH_MODE=required needs a reachable PostgreSQL database; refusing to start without persistent accounts and sessions.");
    }
    const activeOperators = await countActiveOperators();
    if (activeOperators < 1) {
      throw new Error("AUTH_MODE=required has no active operator account. Run `npm run db:init`, then provision the first admin with `npm run operator:create` before starting the service.");
    }
  }

  const app = express();

  // Trust the proxy in managed hosting (Vercel, Render, Replit, ...) so
  // secure cookies work behind their TLS-terminating proxies.
  app.set("trust proxy", 1);

  // --- Middleware ---
  if (options.compression) {
    app.use(compression());
  }
  const allowedOrigins = config.allowedOrigins;
  app.use(cors({
    credentials: true,
    origin(origin, callback) {
      // Same-origin and non-browser clients do not send Origin.
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
  }));
  // 12mb so visit attachments (lab reports / X-rays as data URLs) upload fine
  app.use(express.json({ limit: "12mb" }));
  app.use(express.urlencoded({ extended: false }));

  // --- Sessions ---
  // PostgreSQL-backed when a database is configured, otherwise in-memory.
  const sessionOptions: session.SessionOptions = {
    secret: config.sessionSecret || randomBytes(32).toString("hex"),
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 30 * 24 * 60 * 60 * 1000,
      // "auto" marks the cookie Secure whenever the request arrived over
      // TLS — directly or through the trusted reverse proxy (X-Forwarded-Proto),
      // which covers managed-hosting previews whose runtime NODE_ENV is not
      // "production" — while local plain-http development still works.
      secure: "auto",
      httpOnly: true,
      sameSite: "lax",
    },
  };
  if (storageMode === "postgres" && pool) {
    const PgSession = connectPgSimple(session);
    sessionOptions.store = new PgSession({ pool, createTableIfMissing: true });
  }
  app.use(session(sessionOptions));

  // Baseline browser hardening; HSTS is emitted only for TLS requests as seen
  // by the configured trusted reverse proxy in production.
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (config.nodeEnv === "production" && _req.secure) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  });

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
