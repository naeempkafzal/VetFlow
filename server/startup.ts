import { createServer } from "http";
import { createApp } from "./app";
import { setupVite, serveStatic, log } from "./vite";
import { storage, storageMode } from "./storage";

const PORT = parseInt(process.env.PORT || "5000");

/**
 * Automated vaccination reminder job: creates notifications for every
 * vaccination due within the next 7 days (deduplicated against pending
 * notifications). Runs once at startup and then every 24 hours.
 */
export async function checkVaccinationReminders() {
  try {
    const dueVaccinations = await storage.getVaccinationsDueWithin(7);
    const pending = await storage.getPendingNotifications();
    const existingTitles = new Set(pending.map((n) => n.title));

    for (const vax of dueVaccinations) {
      const key = `Vaccination Due: #${vax.animalId} ${vax.vaccineName}`;
      if (existingTitles.has(key)) continue;

      await storage.createNotification({
        type: "vaccine",
        title: key,
        message: `Animal #${vax.animalId} needs its ${vax.vaccineName} booster (due ${new Date(vax.nextDueDate!).toDateString()}).`,
        targetDate: new Date(vax.nextDueDate!),
      });
      console.log(`🔔 Reminder created: ${key}`);
    }
  } catch (err) {
    console.error("Reminder job failed:", err);
  }
}

(async () => {
  try {
    const app = await createApp({ compression: true });
    const server = createServer(app);

    // Vite dev middleware in development; static dist/ in production.
    if (app.get("env") === "development") {
      await setupVite(app, server);
    } else {
      serveStatic(app);
    }

    // Run the reminder check on startup and then every 24 hours.
    await checkVaccinationReminders();
    setInterval(checkVaccinationReminders, 24 * 60 * 60 * 1000).unref();

    server.listen(PORT, "0.0.0.0", () => {
      log(`VetFlow serving on port ${PORT}`);
      console.log(`🗄️  Storage mode: ${storageMode === "postgres" ? "PostgreSQL" : "in-memory (set DATABASE_URL for persistence)"}`);
      console.log(`🤖 Automation engine: ACTIVE`);
    });
  } catch (err) {
    console.error("Server startup failed:", err);
    process.exit(1);
  }
})();
