import express from "express";
import { storage } from "../storage";
import { parseIdParam } from "./params";
import { sendWhatsApp, whatsappLink, isTwilioConfigured } from "../messaging";

const router = express.Router();

/**
 * Owner WhatsApp message outbox.
 *
 * GET    /api/messages            - list messages (newest first)
 * POST   /api/messages            - compose a draft { animalId?, phone, message, type? }
 * PATCH  /api/messages/:id/sent   - mark as sent (after the one-tap WhatsApp send)
 * POST   /api/messages/:id/send   - automatic sending (only when Twilio is configured)
 * GET    /api/messages/config     - whether auto-send is available (else use the wa.me link)
 */

router.get("/config", (_req, res) => {
  res.json({ autoSend: isTwilioConfigured() });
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

router.post("/", async (req, res) => {
  try {
    const body = req.body;
    if (!body?.phone && !body?.animalId) {
      return res.status(400).json({ error: "A phone number or animalId is required." });
    }
    if (!body?.message) {
      return res.status(400).json({ error: "message is required." });
    }

    // When an animal is given, its owner's phone fills any missing fields.
    let phone = body.phone ? String(body.phone) : "";
    let ownerName = body.ownerName ? String(body.ownerName) : null;
    if (body.animalId) {
      const animal = await storage.getAnimal(Number.parseInt(body.animalId, 10));
      if (!animal) return res.status(400).json({ error: "Animal not found." });
      if (!phone) phone = animal.ownerContact ?? "";
      if (!ownerName) ownerName = animal.ownerName;
    }
    if (!phone) {
      return res.status(400).json({ error: "This animal has no owner phone number saved." });
    }

    const message = await storage.createOwnerMessage({
      animalId: body.animalId ? Number.parseInt(body.animalId, 10) : null,
      ownerName,
      phone,
      type: body.type || "custom",
      message: String(body.message),
      status: "draft",
    });

    res.status(201).json({ ...message, whatsappLink: whatsappLink(message.phone, message.message) });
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
