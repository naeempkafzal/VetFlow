import express from "express";
import { storage, type NewAnimal, type NewVisitRecord } from "../storage";
import { parseIdParam } from "./params";
import { assessAmr, detectAntibiotics } from "@shared/clinical";

// ---------------------------------------------------------------------------
// Animals (mounted at /api/records and /api/animals)
// ---------------------------------------------------------------------------

export const animalsRouter = express.Router();

animalsRouter.get("/", async (_req, res) => {
  try {
    const animals = await storage.getAnimals();
    res.json(animals);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// AMR flags for ALL animals (must be declared before /:id so it isn't swallowed)
animalsRouter.get("/amr-flags", async (req, res) => {
  try {
    const days = Number.parseInt(String(req.query.days ?? "30"), 10) || 30;
    const animals = await storage.getAnimals();
    const flags: { animalId: number; animalName: string; count: number; windowDays: number }[] = [];
    for (const animal of animals) {
      const visits = await storage.getVisitRecords(animal.id);
      const assessment = assessAmr(visits, days);
      if (assessment.flagged) {
        flags.push({ animalId: animal.id, animalName: animal.name, count: assessment.count, windowDays: days });
      }
    }
    res.json(flags);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

animalsRouter.get("/:id", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid animal id." });
    const animal = await storage.getAnimal(id);
    if (!animal) return res.status(404).json({ error: "Animal not found" });
    res.json(animal);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Repeat-antibiotic (AMR) status for one animal — non-blocking clinical flag
animalsRouter.get("/:id/amr", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid animal id." });
    const animal = await storage.getAnimal(id);
    if (!animal) return res.status(404).json({ error: "Animal not found" });
    const days = Number.parseInt(String(req.query.days ?? process.env.AMR_WINDOW_DAYS ?? "30"), 10) || 30;
    const visits = await storage.getVisitRecords(id);
    res.json({ animalId: id, animalName: animal.name, ...assessAmr(visits, days) });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * Registers an animal. The owner is resolved either from `ownerId` or from
 * `ownerName` (+ optional phone/area): an existing matching owner is reused,
 * otherwise a new owner record is created — so the Owners page always stays
 * in sync with animal intake.
 */
animalsRouter.post("/", async (req, res) => {
  try {
    const body = req.body ?? {};
    const name = String(body.name ?? "").trim();
    const species = String(body.species ?? "").trim();
    if (!name || !species) {
      return res.status(400).json({ error: "name and species are required." });
    }

    let ownerId = body.ownerId ? Number.parseInt(body.ownerId, 10) : null;
    let ownerName = body.ownerName ? String(body.ownerName).trim() : null;
    let ownerContact = body.ownerContact ? String(body.ownerContact).trim() : null;

    if (!ownerId && !ownerName) {
      return res.status(400).json({ error: "ownerId or ownerName is required." });
    }

    if (ownerId) {
      if (!Number.isInteger(ownerId)) return res.status(400).json({ error: "ownerId must be a number." });
      const owner = await storage.getOwner(ownerId);
      if (!owner) return res.status(400).json({ error: `Owner with ID ${ownerId} does not exist.` });
      ownerName = owner.name;
      if (!ownerContact) ownerContact = owner.phone ?? null;
    } else {
      const owner = await storage.findOrCreateOwner(
        ownerName!,
        ownerContact ?? null,
        body.ownerArea ?? body.location ?? null,
      );
      ownerId = owner.id;
      ownerName = owner.name;
      ownerContact = owner.phone ?? ownerContact;
    }

    const age = Number.parseInt(body.age, 10);
    const weight = parseFloat(body.weight);
    const animal = await storage.createAnimal({
      ownerId,
      name,
      species,
      breed: body.breed ? String(body.breed) : null,
      age: Number.isInteger(age) ? age : null,
      weight: Number.isFinite(weight) && weight > 0 ? weight.toFixed(2) : null,
      weightUnit: body.weightUnit ? String(body.weightUnit) : "kg",
      priorHistory: body.priorHistory ? String(body.priorHistory) : null,
      lastVaccineDate: body.lastVaccineDate ? new Date(body.lastVaccineDate) : null,
      ownerName: ownerName!,
      ownerContact,
      location: body.location ? String(body.location) : null,
    } as NewAnimal);

    res.status(201).json(animal);
  } catch (err: any) {
    res.status(400).json({ error: err?.issues?.[0]?.message || err.message });
  }
});

// ---------------------------------------------------------------------------
// Visit records (mounted at /api/visit-records)
// ---------------------------------------------------------------------------

export const visitsRouter = express.Router();

visitsRouter.get("/", async (req, res) => {
  try {
    const animalId = req.query.animalId ? parseInt(req.query.animalId as string) : undefined;
    const records = await storage.getVisitRecords(animalId);
    res.json(records);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

visitsRouter.get("/:id", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid visit id." });
    const record = await storage.getVisitRecord(id);
    if (!record) return res.status(404).json({ error: "Visit not found." });
    res.json(record);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * Visit attachments — lab reports, X-rays, photos — stored as data URLs.
 * POST /api/visit-records/:id/attachments { fileName, mimeType?, data }
 * GET  /api/visit-records/:id/attachments
 */
visitsRouter.post("/:id/attachments", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid visit id." });
    const visit = await storage.getVisitRecord(id);
    if (!visit) return res.status(404).json({ error: "Visit not found." });

    const body = req.body ?? {};
    const fileName = String(body.fileName ?? "").trim();
    const data = String(body.data ?? "");
    if (!fileName || !data) {
      return res.status(400).json({ error: "fileName and data are required." });
    }
    // data may be a full data URL ("data:mime;base64,...") or raw base64
    const approxBytes = Math.floor(data.length * 0.75);
    if (approxBytes > 5 * 1024 * 1024) {
      return res.status(400).json({ error: "Attachment too large (max ~5 MB)." });
    }
    const mimeType = body.mimeType
      ? String(body.mimeType)
      : data.startsWith("data:")
        ? data.slice(5, data.indexOf(";")) || "application/octet-stream"
        : "application/octet-stream";

    const attachment = await storage.createVisitAttachment(id, { fileName, mimeType, data });
    res.status(201).json(attachment);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

visitsRouter.get("/:id/attachments", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid visit id." });
    const visit = await storage.getVisitRecord(id);
    if (!visit) return res.status(404).json({ error: "Visit not found." });
    res.json(await storage.getVisitAttachments(id));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

visitsRouter.post("/", async (req, res) => {
  try {
    const body = req.body ?? {};
    const animalId = Number.parseInt(body.animalId, 10);
    if (!Number.isFinite(animalId)) {
      return res.status(400).json({ error: "A valid numeric animalId is required." });
    }
    const animal = await storage.getAnimal(animalId);
    if (!animal) {
      return res.status(400).json({ error: `Animal with ID ${animalId} does not exist` });
    }
    if (!body.diagnosis || !body.treatment) {
      return res.status(400).json({ error: "diagnosis and treatment are required." });
    }

    const record = await storage.createVisitRecord({
      animalId,
      symptoms: body.symptoms ? String(body.symptoms) : null,
      diagnosis: String(body.diagnosis),
      treatment: String(body.treatment),
      medications: body.medications ? String(body.medications) : null,
      veterinarianName: body.veterinarianName ? String(body.veterinarianName) : null,
      notes: body.notes ? String(body.notes) : null,
      visitDate: body.visitDate ? new Date(body.visitDate) : new Date(),
    } as NewVisitRecord);

    // Non-blocking AMR flag: another antibiotic visit inside the window?
    const terms = detectAntibiotics(`${body.medications ?? ""} ${body.treatment ?? ""}`);
    let amrWarning: Record<string, unknown> | undefined;
    if (terms.length > 0) {
      const windowDays = Number.parseInt(process.env.AMR_WINDOW_DAYS || "30", 10) || 30;
      const history = await storage.getVisitRecords(animalId);
      const assessment = assessAmr(history, windowDays);
      if (assessment.flagged) {
        amrWarning = { ...assessment, terms };
        console.log(`⚠️  AMR flag: animal #${animalId} has ${assessment.recent.length} antibiotic visits within ${windowDays} days.`);
      }
    }

    res.status(201).json(amrWarning ? { ...record, amrWarning } : record);
  } catch (err: any) {
    res.status(400).json({ error: err?.issues?.[0]?.message || err.message });
  }
});
