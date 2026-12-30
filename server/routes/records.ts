import express from "express";
import { storage, type NewAnimal, type NewVisitRecord } from "../storage";
import { insertAnimalSchema, insertVisitSchema } from "@shared/schema";
import { parseIdParam } from "./params";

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

animalsRouter.post("/", async (req, res) => {
  try {
    const data = insertAnimalSchema.parse(req.body) as unknown as NewAnimal;
    const animal = await storage.createAnimal(data);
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

visitsRouter.post("/", async (req, res) => {
  try {
    const data = insertVisitSchema.parse(req.body) as unknown as NewVisitRecord;
    const animal = await storage.getAnimal(data.animalId);
    if (!animal) {
      return res.status(400).json({ error: `Animal with ID ${data.animalId} does not exist` });
    }
    const record = await storage.createVisitRecord(data);
    res.status(201).json(record);
  } catch (err: any) {
    res.status(400).json({ error: err?.issues?.[0]?.message || err.message });
  }
});
