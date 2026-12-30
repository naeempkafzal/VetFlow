import express from "express";
import { storage } from "../storage";
import { parseIdParam } from "./params";

const router = express.Router();

/**
 * Vaccinations + reusable protocol templates.
 *
 * GET  /api/vaccinations?animalId=        - list (optionally per animal)
 * GET  /api/vaccinations/due-soon?days=7  - due within the window
 * GET  /api/vaccinations/protocols        - reusable protocol templates
 * POST /api/vaccinations                   - record a shot
 *        { animalId, vaccineName?, dateAdministered?, nextDueDate?,
 *          administeredBy?, protocolId?, doseNumber? }
 *        When a protocolId is given and nextDueDate is omitted, the next due
 *        date is computed from the protocol (series gap or booster cadence).
 */

router.get("/protocols", async (_req, res) => {
  try {
    res.json(await storage.getVaccineProtocols());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get("/", async (req, res) => {
  try {
    const animalId = req.query.animalId ? parseInt(req.query.animalId as string) : undefined;
    const rows = await storage.getVaccinations(animalId);
    res.json(rows);
  } catch (err) {
    console.error("GET /api/vaccinations ERROR:", err);
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get("/due-soon", async (req, res) => {
  try {
    const days = req.query.days ? parseInt(req.query.days as string) : 7;
    const rows = await storage.getVaccinationsDueWithin(days);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/", async (req, res) => {
  try {
    const body = req.body;

    if (!body || typeof body !== "object") {
      return res.status(400).json({ error: "Request body is missing." });
    }

    const animalId = parseInt(body.animalId);
    if (!Number.isFinite(animalId)) {
      return res.status(400).json({ error: "A valid numeric animalId is required." });
    }
    const animal = await storage.getAnimal(animalId);
    if (!animal) {
      return res.status(400).json({ error: `Animal with ID ${animalId} does not exist.` });
    }

    let vaccineName = body.vaccineName ? String(body.vaccineName) : "";
    let nextDueDate: Date | null = body.nextDueDate ? new Date(body.nextDueDate) : null;

    // Protocol-driven due dates: series gap between doses, booster after the last
    if (body.protocolId) {
      const protocolId = parseIdParam(String(body.protocolId));
      if (protocolId == null) return res.status(400).json({ error: "protocolId must be a number." });
      const protocol = await storage.getVaccineProtocol(protocolId);
      if (!protocol) return res.status(400).json({ error: `Vaccine protocol #${protocolId} not found.` });

      if (!vaccineName) vaccineName = protocol.name;

      if (!nextDueDate || isNaN(nextDueDate.getTime())) {
        const dateAdministered = body.dateAdministered ? new Date(body.dateAdministered) : new Date();
        const doseNumber = Number.parseInt(body.doseNumber, 10);
        const dose = Number.isFinite(doseNumber) && doseNumber >= 1 ? doseNumber : 1;
        const interval =
          dose < protocol.totalDoses ? protocol.doseIntervalDays : protocol.boosterIntervalDays;
        const due = new Date(dateAdministered);
        due.setDate(due.getDate() + interval);
        nextDueDate = due;
      }
    }

    if (!vaccineName) {
      return res.status(400).json({ error: "vaccineName is required." });
    }

    const newVaccination = await storage.createVaccination({
      animalId,
      vaccineName,
      dateAdministered: body.dateAdministered ? new Date(body.dateAdministered) : new Date(),
      nextDueDate: nextDueDate && !isNaN(nextDueDate.getTime()) ? nextDueDate : null,
      administeredBy: body.administeredBy || null,
    });

    res.status(201).json(newVaccination);
  } catch (err) {
    console.error("POST /api/vaccinations FAILED:", err);
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
