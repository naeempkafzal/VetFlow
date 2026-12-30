import type { Express } from "express";
import { animalsRouter, visitsRouter } from "./routes/records";
import inventoryRouter from "./routes/inventory";
import vaccinationsRouter from "./routes/vaccinations";
import appointmentsRouter from "./routes/appointments";
import outbreaksRouter from "./routes/outbreaks";
import notificationsRouter from "./routes/notifications";
import billingsRouter from "./routes/billings";
import messagesRouter from "./routes/messages";
import { storageMode } from "./storage";

/**
 * Registers every API route on the given Express app.
 * Endpoints:
 *   GET/POST  /api/records, /api/animals      - animal records
 *   GET       /api/animals/:id               - single animal
 *   GET/POST  /api/visit-records             - medical visits (?animalId= to filter)
 *   GET/POST  /api/inventory                 - stock items
 *   GET       /api/inventory/forecast/:id     - depletion forecast
 *   POST      /api/inventory/deduct/:id       - deduct stock
 *   GET/POST  /api/vaccinations              - vaccination records
 *   GET       /api/vaccinations/due-soon      - due within N days (?days=7)
 *   GET/POST  /api/appointments              - appointments
 *   PATCH     /api/appointments/:id/status   - update status
 *   GET/POST  /api/outbreaks                 - disease outbreaks
 *   PATCH     /api/outbreaks/:id/status      - update status
 *   GET       /api/notifications             - pending alerts
 *   PATCH     /api/notifications/:id/read    - mark as read
 *   GET|POST  /api/billings                   - bills with line items
 *   GET       /api/billings/:id              - single bill (invoice view)
 *   PATCH     /api/billings/:id/status        - mark paid / unpaid
 *   GET|POST  /api/messages                   - owner WhatsApp outbox
 *   PATCH     /api/messages/:id/sent          - mark message as sent
 *   POST      /api/messages/:id/send         - auto-send (needs Twilio config)
 *   GET       /api/health                    - service health
 */
async function registerRoutes(app: Express) {
  // Animals are exposed under both paths: the UI uses /api/records
  // while the dashboard/analytics pages use /api/animals.
  app.use("/api/records", animalsRouter);
  app.use("/api/animals", animalsRouter);
  app.use("/api/visit-records", visitsRouter);
  app.use("/api/inventory", inventoryRouter);
  app.use("/api/vaccinations", vaccinationsRouter);
  app.use("/api/appointments", appointmentsRouter);
  app.use("/api/outbreaks", outbreaksRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/billings", billingsRouter);
  app.use("/api/messages", messagesRouter);

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      mode: storageMode,
      timestamp: new Date().toISOString(),
    });
  });
}

export { registerRoutes };
