import express from "express";
import { storage } from "../storage";
import { parseIdParam } from "./params";
import { sendWhatsApp, whatsappLink, isTwilioConfigured } from "../messaging";
import {
  clinicLanguage,
  clinicName,
  normalizeLanguageMode,
  renderTemplate,
  type MessageEventType,
  type TemplateParams,
} from "@shared/templates";
import { balanceDue, formatDate, formatDateTime, formatPKR } from "@shared/format";

const router = express.Router();

/**
 * Owner WhatsApp message outbox. Templates are typed by event
 * (vaccination | appointment | payment) and rendered fully in ONE language
 * mode (URDU_SCRIPT | ROMAN_URDU | ENGLISH) — no mixed-script stitching.
 *
 * GET    /api/messages            - list messages (newest first)
 * POST   /api/messages            - compose a draft. When `message` is omitted
 *        for a typed event, the server renders the template from the records:
 *        vaccination -> the animal's next due shot
 *        appointment -> the animal's next scheduled visit
 *        payment     -> the bill's outstanding balance (billId required)
 * PATCH  /api/messages/:id/sent   - mark as sent (after the one-tap send)
 * POST   /api/messages/:id/send   - automatic sending (only when Twilio configured)
 * GET    /api/messages/config     - auto-send availability + clinic language
 */

router.get("/config", (_req, res) => {
  res.json({ autoSend: isTwilioConfigured(), language: clinicLanguage() });
});

router.get("/", async (_req, res) => {
  try {
    const rows = await storage.getOwnerMessages();
    // Attach the one-tap WhatsApp link for each draft (client opens it).
    res.json(rows.map((m) => ({ ...m, whatsappLink: whatsappLink(m.phone, m.message) })));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/** Renders the template params for a typed event from the stored records. */
async function buildTemplateParams(
  type: MessageEventType,
  ctx: { animalId: number | null; billId: number | null; ownerName: string | null },
): Promise<TemplateParams | null> {
  const params: TemplateParams = { ownerName: ctx.ownerName, clinicName: clinicName() };

  if (type === "vaccination" && ctx.animalId) {
    const animal = await storage.getAnimal(ctx.animalId);
    if (!animal) return null;
    params.ownerName = params.ownerName || animal.ownerName;
    params.animalName = animal.name;
    const shots = (await storage.getVaccinations(animal.id)).filter((v) => v.nextDueDate);
    if (shots.length === 0) return null;
    const now = Date.now();
    const sorted = shots.sort(
      (a, b) => new Date(a.nextDueDate!).getTime() - new Date(b.nextDueDate!).getTime(),
    );
    const next = sorted.find((v) => new Date(v.nextDueDate!).getTime() >= now) ?? sorted[0];
    params.vaccineName = next.vaccineName;
    params.dueDate = formatDate(next.nextDueDate);
    return params;
  }

  if (type === "appointment" && ctx.animalId) {
    const animal = await storage.getAnimal(ctx.animalId);
    if (!animal) return null;
    params.ownerName = params.ownerName || animal.ownerName;
    params.animalName = animal.name;
    const upcoming = (await storage.getAppointments())
      .filter((a) => a.animalId === animal.id && a.status === "scheduled")
      .filter((a) => new Date(a.appointmentDate).getTime() >= Date.now())
      .sort((a, b) => new Date(a.appointmentDate).getTime() - new Date(b.appointmentDate).getTime());
    if (upcoming.length === 0) return null;
    params.reason = upcoming[0].reason;
    params.appointmentDate = formatDateTime(upcoming[0].appointmentDate);
    return params;
  }

  if (type === "payment" && ctx.billId) {
    const bill = await storage.getBilling(ctx.billId);
    if (!bill) return null;
    params.ownerName = params.ownerName || bill.ownerName;
    params.billNumber = bill.billNumber;
    params.balance = formatPKR(balanceDue(bill.totalAmount, bill.amountPaid));
    return params;
  }

  return null;
}

router.post("/", async (req, res) => {
  try {
    const body = req.body ?? {};
    const languageMode = normalizeLanguageMode(body.languageMode, clinicLanguage());
    const billId = body.billId ? Number.parseInt(body.billId, 10) : null;
    if (billId != null && !Number.isFinite(billId)) {
      return res.status(400).json({ error: "billId must be a number." });
    }
    const type: string = billId ? (body.type || "payment") : (body.type || "custom");
    const animalId = body.animalId ? Number.parseInt(body.animalId, 10) : null;

    if (!body?.phone && !animalId && !billId) {
      return res.status(400).json({ error: "A phone number, animalId or billId is required." });
    }

    // --- resolve recipient ---
    let phone = body.phone ? String(body.phone) : "";
    let ownerName = body.ownerName ? String(body.ownerName) : null;

    if (animalId) {
      const animal = await storage.getAnimal(animalId);
      if (!animal) return res.status(400).json({ error: "Animal not found." });
      if (!phone) phone = animal.ownerContact ?? "";
      if (!ownerName) ownerName = animal.ownerName;
    }

    if (billId) {
      const bill = await storage.getBilling(billId);
      if (!bill) return res.status(400).json({ error: "Bill not found." });
      ownerName = ownerName || bill.ownerName;
      if (!phone) {
        phone =
          (await storage.resolveOwnerContact(bill.ownerId, bill.ownerName, bill.visitId)) ?? "";
      }
    }

    if (!phone) {
      return res
        .status(400)
        .json({ error: animalId ? "This animal has no owner phone number saved." : "No phone number could be resolved for this bill." });
    }

    // --- message text: explicit text wins; typed events auto-render ---
    let message = body.message ? String(body.message) : "";
    if (!message && type !== "custom") {
      const params = await buildTemplateParams(type as MessageEventType, { animalId, billId, ownerName });
      if (!params) {
        const hint =
          type === "vaccination"
            ? "No vaccination with a due date on record for this animal."
            : type === "appointment"
              ? "No upcoming appointment for this animal."
              : "Bill not found.";
        return res.status(400).json({ error: hint });
      }
      message = renderTemplate(type as MessageEventType, languageMode, params);
    }
    if (!message) {
      return res.status(400).json({ error: "message is required." });
    }

    const saved = await storage.createOwnerMessage({
      animalId,
      billId,
      ownerName,
      phone,
      type,
      message,
      status: "draft",
      languageMode,
    });

    res.status(201).json({ ...saved, whatsappLink: whatsappLink(saved.phone, saved.message) });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.patch("/:id/sent", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid message id." });
    const message = await storage.markOwnerMessageSent(id);
    if (!message) return res.status(404).json({ error: "Message not found." });
    res.json({ ...message, whatsappLink: whatsappLink(message.phone, message.message) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/:id/send", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid message id." });

    const messages = await storage.getOwnerMessages();
    const message = messages.find((m) => m.id === id);
    if (!message) return res.status(404).json({ error: "Message not found." });

    const result = await sendWhatsApp(message.phone, message.message);
    if (result.notConfigured) {
      return res.status(501).json({
        error:
          "Automatic sending is not configured. Use the WhatsApp button (wa.me link) or set the TWILIO_* environment variables to enable auto-send.",
      });
    }
    if (!result.sent) {
      return res.status(502).json({ error: result.error || "Sending failed." });
    }

    const sent = await storage.markOwnerMessageSent(id);
    res.json({ ...sent, autoSent: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
