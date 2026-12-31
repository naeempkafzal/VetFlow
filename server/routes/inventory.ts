import express from "express";
import { storage, computeInventoryForecast } from "../storage";
import { parseIdParam } from "./params";

const router = express.Router();

function strictNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

// --- 1. GET: List Inventory ---
router.get("/", async (_req, res) => {
  try {
    const items = await storage.getInventory();
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 2. GET: Consumption Forecast for a single item ---
router.get("/forecast/:id", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid item id." });
    const item = await storage.getInventoryItem(id);
    if (!item) return res.status(404).json({ error: "Item not found" });
    res.json(computeInventoryForecast(item));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 3. POST: Create Item ---
// Keeps quantity / currentStock and lowStockThreshold / minStockLevel in sync.
router.post("/", async (req, res) => {
  try {
    const body = req.body;
    const quantity = strictNumber(body.quantity);
    const cost = strictNumber(body.cost);
    const lowStockThreshold = body.lowStockThreshold != null ? strictNumber(body.lowStockThreshold) : 10;

    if (typeof body.itemName !== "string" || !body.itemName.trim() || quantity == null || !Number.isSafeInteger(quantity) || quantity < 0 || cost == null || cost < 0 || lowStockThreshold == null || !Number.isSafeInteger(lowStockThreshold) || lowStockThreshold < 0) {
      return res.status(400).json({ error: "itemName, a non-negative quantity and a numeric cost are required." });
    }

    const newItem = await storage.createInventoryItem({
      itemName: body.itemName.trim(),
      category: body.category || null,
      unit: body.unit || "pcs",
      quantity,
      currentStock: quantity,
      cost: cost.toFixed(2),
      lowStockThreshold,
      minStockLevel: lowStockThreshold,
      initialStock: quantity,
    });

    res.status(201).json(newItem);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// --- 4. POST: Deduct Stock (creates a low-stock notification when crossing the threshold) ---
router.post("/deduct/:id", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid item id." });
    const amount = strictNumber(req.body?.amount);
    if (amount == null || !Number.isSafeInteger(amount) || amount <= 0) {
      return res.status(400).json({ error: "A positive integer 'amount' is required." });
    }
    const item = await storage.deductStock(id, amount);
    res.json(item);
  } catch (err: any) {
    const status = /not found/.test(err.message) ? 404 : 400;
    res.status(status).json({ error: err.message });
  }
});

export default router;
