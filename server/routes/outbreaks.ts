import express from "express";
import { storage } from "../storage";
import type { Outbreak } from "@shared/schema";
import { parseIdParam } from "./params";
import { buildOutbreakAdvisory, clinicLanguage, clinicName, normalizeLanguageMode } from "@shared/templates";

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

/**
 * GET /api/outbreaks
 *   ?status=active|contained|resolved   - filter by status
 *   ?locality=<text>                    - case-insensitive match on location/province
 *   ?days=30                            - reported within the last N days
 */
router.get("/", async (req, res) => {
  try {
    const { status, locality, days } = req.query;
    let rows = await storage.getOutbreaks();

    if (status) rows = rows.filter((o) => o.status === String(status));
    if (locality) {
      const needle = String(locality).toLowerCase();
      rows = rows.filter((o) =>
        [o.location, o.province].some((f) => (f ?? "").toLowerCase().includes(needle)),
      );
    }
    if (days) {
      const cutoff = Date.now() - Number.parseInt(String(days), 10) * 24 * 60 * 60 * 1000;
      rows = rows.filter((o) => new Date(o.reportedDate).getTime() >= cutoff);
    }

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

// --- 4. GET: Copy/share-ready advisory snippet (WhatsApp formatter) ---
router.get("/:id/advisory", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid outbreak id." });
    const rows = await storage.getOutbreaks();
    const outbreak = rows.find((o) => o.id === id);
    if (!outbreak) return res.status(404).json({ error: "Outbreak not found." });

    const mode = normalizeLanguageMode(req.query.lang, clinicLanguage());
    const text = buildOutbreakAdvisory(outbreak, mode, clinicName());
    res.json({ text, languageMode: mode });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
