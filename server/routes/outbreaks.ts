import express from "express";
import { storage } from "../storage";
import type { Outbreak } from "@shared/schema";
import { parseIdParam } from "./params";

const router = express.Router();

/**
 * The client UI works with `disease` / `province` / `geoCoordinates` /
 * `advisory`, while the database stores `diseaseName` / `location` etc.
 * This keeps the public API shape stable for the UI.
 */
function toClientOutbreak(row: Outbreak) {
  return {
    ...row,
    disease: row.diseaseName,
    province: row.province ?? row.location,
  };
}

// --- 1. GET: List outbreaks ---
router.get("/", async (_req, res) => {
  try {
    const rows = await storage.getOutbreaks();
    res.json(rows.map(toClientOutbreak));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 2. POST: Report an outbreak ---
router.post("/", async (req, res) => {
  try {
    const body = req.body;

    // Accept both the UI field names and the canonical schema field names.
    const diseaseName = body.diseaseName || body.disease;
    const location = body.location || body.province;
    const province = body.province || body.location;
    const status = body.status || "active";

    if (!diseaseName) return res.status(400).json({ error: "disease is required." });
    if (!location) return res.status(400).json({ error: "province/location is required." });

    const outbreak = await storage.createOutbreak({
      diseaseName,
      location,
      province,
      geoCoordinates: body.geoCoordinates || null,
      advisory: body.advisory || null,
      status,
      affectedCount: body.affectedCount ? parseInt(body.affectedCount) : 0,
    });

    res.status(201).json(toClientOutbreak(outbreak));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// --- 3. PATCH: Update outbreak status (active / contained / resolved) ---
router.patch("/:id/status", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid outbreak id." });
    const { status } = req.body;
    if (!status) return res.status(400).json({ error: "status is required." });

    const outbreak = await storage.updateOutbreakStatus(id, status);
    if (!outbreak) return res.status(404).json({ error: "Outbreak not found." });
    res.json(toClientOutbreak(outbreak));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
