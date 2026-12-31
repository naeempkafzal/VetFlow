import type { Express, Request } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { loadRuntimeConfig } from "./config";
import { authenticateOperator, getCurrentOperator } from "./authentication";
import { reserveLoginAttempt } from "./login-rate-limit";
import { animalsRouter, visitsRouter } from "./routes/records";
import ownersRouter from "./routes/owners";
import inventoryRouter from "./routes/inventory";
import vaccinationsRouter from "./routes/vaccinations";
import appointmentsRouter from "./routes/appointments";
import outbreaksRouter from "./routes/outbreaks";
import notificationsRouter from "./routes/notifications";
import billingsRouter from "./routes/billings";
import messagesRouter from "./routes/messages";
import analyticsRouter from "./routes/analytics";
import { storageMode } from "./storage";

/**
 * Registers every API route on the given Express app.
 * Endpoints:
 *   GET/POST  /api/records, /api/animals      - animal records
 *   GET       /api/animals/:id                - single animal
 *   GET       /api/records/amr-flags          - repeat-antibiotic flags (all animals)
 *   GET       /api/records/:id/amr            - AMR status for one animal
 *   GET/POST  /api/visit-records              - medical visits (?animalId= filter)
 *   GET/POST  /api/visit-records/:id/attachments - lab reports / X-rays / photos
 *   GET/POST  /api/owners                     - owners with running balance
 *   GET/POST  /api/inventory                  - stock items
 *   GET       /api/inventory/forecast/:id     - depletion forecast
 *   POST      /api/inventory/deduct/:id       - deduct stock
 *   GET/POST  /api/vaccinations              - vaccination records
 *   GET       /api/vaccinations/protocols     - reusable protocol templates
 *   GET       /api/vaccinations/due-soon      - due within N days (?days=7)
 *   GET/POST  /api/appointments              - appointments (409 on slot conflicts)
 *   PATCH     /api/appointments/:id/status   - update status
 *   GET/POST  /api/outbreaks                 - disease outbreaks (filters + advisory export)
 *   PATCH     /api/outbreaks/:id/status      - update status
 *   GET       /api/notifications             - pending alerts
 *   PATCH     /api/notifications/:id/read    - mark as read
 *   GET|POST  /api/billings                   - bills (ledger: partial payments, auto stock deduct)
 *   GET       /api/billings/:id               - single bill (invoice view)
 *   PATCH     /api/billings/:id/status        - paid / unpaid / void
 *   PATCH     /api/billings/:id/payment        - record a payment {amount, method}
 *   GET|POST  /api/messages                   - owner WhatsApp outbox (typed templates)
 *   PATCH     /api/messages/:id/sent          - mark message as sent
 *   POST      /api/messages/:id/send          - auto-send (needs Twilio config)
 *   GET       /api/analytics/monthly          - monthly ledger for exports
 *   GET       /api/health                     - service health
 */
async function registerRoutes(app: Express) {
  const config = loadRuntimeConfig();
  type AuthSession = Request["session"] & {
    authenticated?: boolean;
    authMode?: "token" | "accounts";
    operatorId?: number;
    sessionVersion?: number;
  };
  const getSessionOperator = async (req: Request) => {
    const session = req.session as AuthSession;
    if (!session.operatorId || !Number.isInteger(session.sessionVersion)) return null;
    return getCurrentOperator(session.operatorId, session.sessionVersion);
  };
  const publicOperator = (operator: Awaited<ReturnType<typeof getCurrentOperator>>) => operator
    ? { id: operator.id, username: operator.username, displayName: operator.displayName, role: operator.role }
    : null;

  app.get("/api/auth/session", async (req, res) => {
    try {
      const session = req.session as AuthSession;
      if (config.authMode === "token") {
        const authenticated = session.authenticated === true && session.authMode === "token";
        return res.json({ mode: config.authMode, authenticated, operator: null });
      }
      const operator = await getSessionOperator(req);
      return res.json({ mode: config.authMode, authenticated: Boolean(operator), operator: publicOperator(operator) });
    } catch (error) {
      console.error("Authentication session lookup failed:", (error as Error).message);
      return res.status(503).json({ error: "Authentication service is temporarily unavailable." });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    const isTokenMode = config.authMode === "token";
    const rawIdentifier = isTokenMode ? req.body?.token : req.body?.username;
    const identifier = typeof rawIdentifier === "string" && rawIdentifier.length <= 4096
      ? rawIdentifier.trim().toLowerCase()
      : "invalid-input";
    try {
      const throttle = await reserveLoginAttempt(req.ip || req.socket.remoteAddress || "unknown", isTokenMode ? "shared-token" : identifier);
      if (throttle.limited) {
        res.setHeader("Retry-After", String(throttle.retryAfter));
        return res.status(429).json({ error: "Too many sign-in attempts. Try again later." });
      }

      let operator: Awaited<ReturnType<typeof authenticateOperator>> = null;
      if (isTokenMode) {
        const supplied = req.body?.token;
        const configuredDigest = createHash("sha256").update(config.adminToken).digest();
        const suppliedDigest = createHash("sha256").update(typeof supplied === "string" ? supplied : "").digest();
        if (typeof supplied === "string" && timingSafeEqual(suppliedDigest, configuredDigest)) {
          return req.session.regenerate((error) => {
            if (error) return res.status(500).json({ error: "Unable to create sign-in session." });
            (req.session as AuthSession).authenticated = true;
            (req.session as AuthSession).authMode = "token";
            req.session.save((saveError) => {
              if (saveError) return res.status(500).json({ error: "Unable to save sign-in session." });
              return res.json({ mode: config.authMode, authenticated: true, operator: null });
            });
          });
        }
      } else {
        if (typeof req.body?.username === "string" && typeof req.body?.password === "string") {
          operator = await authenticateOperator(req.body.username, req.body.password);
        } else {
          await authenticateOperator("", "");
        }
      }

      if (!operator) return res.status(401).json({ error: "Invalid username or password." });
      return req.session.regenerate((error) => {
        if (error) return res.status(500).json({ error: "Unable to create sign-in session." });
        const session = req.session as AuthSession;
        session.authenticated = true;
        session.authMode = "accounts";
        session.operatorId = operator!.id;
        session.sessionVersion = operator!.sessionVersion;
        req.session.save((saveError) => {
          if (saveError) return res.status(500).json({ error: "Unable to save sign-in session." });
          return res.json({ mode: config.authMode, authenticated: true, operator: publicOperator(operator) });
        });
      });
    } catch (error) {
      console.error("Authentication request failed:", (error as Error).message);
      return res.status(503).json({ error: "Authentication service is temporarily unavailable." });
    }
  });
  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((error) => {
      if (error) return res.status(500).json({ error: "Unable to end session." });
      res.clearCookie("connect.sid", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" });
      res.status(204).end();
    });
  });
  app.use("/api", (req, res, next) => {
    if (req.path === "/health" || req.path === "/auth/session" || req.path === "/auth/login" || req.path === "/auth/logout") return next();
    if (config.authMode === "optional") return next();
    const session = req.session as AuthSession;
    if (config.authMode === "token") {
      if (session.authenticated === true && session.authMode === "token") return next();
      return res.status(401).json({ error: "Authentication required." });
    }
    void getSessionOperator(req).then((operator) => {
      if (operator) return next();
      return res.status(401).json({ error: "Authentication required." });
    }).catch((error) => {
      console.error("Authentication check failed:", (error as Error).message);
      return res.status(503).json({ error: "Authentication service is temporarily unavailable." });
    });
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      mode: storageMode,
      authMode: config.authMode,
      timestamp: new Date().toISOString(),
    });
  });

  // Animals are exposed under both paths: the UI uses /api/records
  // while the dashboard/analytics pages use /api/animals.
  app.use("/api/records", animalsRouter);
  app.use("/api/animals", animalsRouter);
  app.use("/api/visit-records", visitsRouter);
  app.use("/api/owners", ownersRouter);
  app.use("/api/inventory", inventoryRouter);
  app.use("/api/vaccinations", vaccinationsRouter);
  app.use("/api/appointments", appointmentsRouter);
  app.use("/api/outbreaks", outbreaksRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/billings", billingsRouter);
  app.use("/api/messages", messagesRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));
}

export { registerRoutes };
