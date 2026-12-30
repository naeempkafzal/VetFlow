import { createServer } from "http";
import { createApp } from "./app";
import { setupVite, serveStatic, log } from "./vite";
import { storage, storageMode } from "./storage";
import { normalizePkPhone } from "./messaging";

const PORT = parseInt(process.env.PORT || "5000");

/**
 * Automated reminder job. Creates, deduplicated:
 *  - vet-facing notifications for vaccinations due within 7 days
 *  - owner-facing WhatsApp drafts for those same vaccinations
 *  - owner-facing WhatsApp drafts for appointments in the next 2 days
 * Runs once at startup and then every 24 hours.
 */
export async function checkVaccinationReminders() {
  try {
    // --- Vet-facing: vaccination due alerts ---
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

    // --- Owner-facing: WhatsApp vaccination reminders ---
    for (const vax of dueVaccinations) {
      const animal = await storage.getAnimal(vax.animalId);
      const phone = normalizePkPhone(animal?.ownerContact);
      if (!animal || !phone) continue;

      const dedupeKey = `owner-vax-${vax.id}`;
      if (await storage.getOwnerMessageByDedupeKey(dedupeKey)) continue;

      await storage.createOwnerMessage({
        animalId: animal.id,
        ownerName: animal.ownerName,
        phone: animal.ownerContact!,
        type: "vaccination",
        message:
          `محترم ${animal.ownerName}، آپ کے جانور '${animal.name}' کی ${vax.vaccineName} ` +
          `ویکسین ${new Date(vax.nextDueDate!).toLocaleDateString("en-GB")} کو دینے کا وقت قریب ہے۔ ` +
          `براہ کرم اپائنٹمنٹ کروائیں۔ - VetFlow`,
        status: "draft",
        dedupeKey,
      });
      console.log(`💬 Owner reminder drafted: ${animal.ownerName} (${vax.vaccineName})`);
    }

    // --- Owner-facing: WhatsApp appointment reminders (next 2 days) ---
    const appointments = await storage.getAppointments();
    const soon = appointments.filter((a) => {
      if (a.status !== "scheduled") return false;
      const when = new Date(a.appointmentDate).getTime();
      return when >= Date.now() && when <= Date.now() + 2 * 24 * 60 * 60 * 1000;
    });

    for (const apt of soon) {
      // Appointments only store the owner name; look the number up via the linked animal.
      let ownerPhone: string | null = null;
      let ownerName = apt.ownerName;
      if (apt.animalId) {
        const animal = await storage.getAnimal(apt.animalId);
        if (animal) {
          ownerPhone = normalizePkPhone(animal.ownerContact) ? animal.ownerContact : null;
          ownerName = ownerName || animal.ownerName;
        }
      }
      if (!ownerPhone) continue; // no reachable phone number

      const dedupeKey = `owner-apt-${apt.id}`;
      if (await storage.getOwnerMessageByDedupeKey(dedupeKey)) continue;

      await storage.createOwnerMessage({
        animalId: apt.animalId,
        ownerName,
        phone: ownerPhone,
        type: "appointment",
        message:
          `یاد دہانی: آپ کی '${apt.reason}' کی اپائنٹمنٹ ` +
          `${new Date(apt.appointmentDate).toLocaleString("en-GB")} کو مقرر ہے۔ ` +
          `براہ کرم وقت پر پہنچیں۔ - VetFlow`,
        status: "draft",
        dedupeKey,
      });
      console.log(`💬 Owner reminder drafted: ${apt.ownerName} (appointment)`);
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
