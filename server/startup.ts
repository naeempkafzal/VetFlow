import { createServer } from "http";
import { createApp } from "./app";
import { setupVite, serveStatic, log } from "./vite";
import { storage, storageMode } from "./storage";
import { balanceDue, formatDate, formatDateTime, formatPKR, formatBillNumber } from "@shared/format";
import { clinicLanguage, clinicName, renderTemplate } from "@shared/templates";
import { normalizePkPhone } from "./messaging";

const PORT = parseInt(process.env.PORT || "5000");

/**
 * Automated reminder job. Creates, deduplicated by key:
 *  - vet-facing notifications for vaccinations due within 7 days
 *  - owner-facing WhatsApp drafts for those same vaccinations
 *  - owner-facing WhatsApp drafts for appointments in the next 2 days
 *  - owner-facing WhatsApp payment nudges for bills with an outstanding balance
 * Runs once at startup and then every 24 hours. All owner drafts are rendered
 * through the (event × language) template engine in the clinic's language.
 */
export async function checkVaccinationReminders() {
  try {
    const lang = clinicLanguage();
    const clinic = clinicName();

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
      if (!animal || !normalizePkPhone(animal.ownerContact)) continue;

      const dedupeKey = `owner-vax-${vax.id}`;
      if (await storage.getOwnerMessageByDedupeKey(dedupeKey)) continue;

      await storage.createOwnerMessage({
        animalId: animal.id,
        ownerName: animal.ownerName,
        phone: animal.ownerContact!,
        type: "vaccination",
        languageMode: lang,
        message: renderTemplate("vaccination", lang, {
          ownerName: animal.ownerName,
          animalName: animal.name,
          vaccineName: vax.vaccineName,
          dueDate: formatDate(vax.nextDueDate),
          clinicName: clinic,
        }),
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
        languageMode: lang,
        message: renderTemplate("appointment", lang, {
          ownerName,
          reason: apt.reason,
          appointmentDate: formatDateTime(apt.appointmentDate),
          clinicName: clinic,
        }),
        status: "draft",
        dedupeKey,
      });
      console.log(`💬 Owner reminder drafted: ${apt.ownerName} (appointment)`);
    }

    // --- Owner-facing: WhatsApp payment nudges for outstanding balances ---
    const bills = await storage.getBillings();
    const dueBills = bills.filter((b) => b.status === "unpaid" || b.status === "partial");
    for (const bill of dueBills) {
      const dedupeKey = `payment-nudge-${bill.id}`;
      if (await storage.getOwnerMessageByDedupeKey(dedupeKey)) continue;

      const phone = await storage.resolveOwnerContact(bill.ownerId, bill.ownerName, bill.visitId);
      if (!phone || !normalizePkPhone(phone)) continue;

      await storage.createOwnerMessage({
        billId: bill.id,
        ownerName: bill.ownerName,
        phone,
        type: "payment",
        languageMode: lang,
        message: renderTemplate("payment", lang, {
          ownerName: bill.ownerName,
          billNumber: bill.billNumber || formatBillNumber(bill.id),
          balance: formatPKR(balanceDue(bill.totalAmount, bill.amountPaid)),
          clinicName: clinic,
        }),
        status: "draft",
        dedupeKey,
      });
      console.log(`💬 Payment nudge drafted: ${bill.ownerName} (${bill.billNumber})`);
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
