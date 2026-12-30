import express from "express";
import { storage } from "../storage";

const router = express.Router();

// --- 1. GET: List vaccinations (optionally filtered by animal) ---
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

// --- 2. GET: Vaccinations due within the next N days (default 7) ---
router.get("/due-soon", async (req, res) => {
  try {
    const days = req.query.days ? parseInt(req.query.days as string) : 7;
    const rows = await storage.getVaccinationsDueWithin(days);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 3. POST: Record a vaccination ---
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
    if (!body.vaccineName) {
      return res.status(400).json({ error: "vaccineName is required." });
    }

    const newVaccination = await storage.createVaccination({
      animalId,
      vaccineName: body.vaccineName,
      dateAdministered: body.dateAdministered ? new Date(body.dateAdministered) : new Date(),
      nextDueDate: body.nextDueDate ? new Date(body.nextDueDate) : null,
      administeredBy: body.administeredBy || null,
    });

    res.status(201).json(newVaccination);
  } catch (err) {
    console.error("POST /api/vaccinations FAILED:", err);
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
