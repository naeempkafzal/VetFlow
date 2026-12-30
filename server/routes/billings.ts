import express from "express";
import { storage, type BillItemInput } from "../storage";
import { parseIdParam } from "./params";

const router = express.Router();

/**
 * GET /api/billings          - list all bills (newest first), each with items
 * GET /api/billings?status=unpaid - filter by status
 * POST /api/billings         - create a bill { visitId?, ownerName?, description?, items: [{description, quantity, unitPrice}] }
 *   The total is computed server-side from the line items (never trusted from the client).
 * GET /api/billings/:id      - one bill with items (used by the invoice/print view)
 * PATCH /api/billings/:id/status { status: "paid" | "unpaid" }
 */

router.get("/", async (req, res) => {
  try {
    const rows = await storage.getBillings();
    const status = req.query.status as string | undefined;
    const filtered = status ? rows.filter((b) => b.status === status) : rows;
    res.json(filtered);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid bill id." });
    const bill = await storage.getBilling(id);
    if (!bill) return res.status(404).json({ error: "Bill not found." });
    res.json(bill);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/", async (req, res) => {
  try {
    const body = req.body;
    const rawItems = Array.isArray(body?.items) ? body.items : [];

    const items: BillItemInput[] = rawItems
      .map((item: any) => ({
        description: String(item?.description ?? "").trim(),
        quantity: Number.parseInt(item?.quantity, 10),
        unitPrice: Number.parseFloat(item?.unitPrice),
      }))
      .filter(
        (item: BillItemInput) =>
          item.description &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0 &&
          Number.isFinite(item.unitPrice) &&
          item.unitPrice >= 0,
      );

    if (items.length === 0) {
      return res
        .status(400)
        .json({ error: "At least one valid line item (description, quantity > 0, unit price >= 0) is required." });
    }

    const bill = await storage.createBilling({
      visitId: body.visitId ? Number.parseInt(body.visitId, 10) : null,
      ownerName: body.ownerName ? String(body.ownerName) : null,
      description: body.description ? String(body.description) : null,
      status: body.status === "paid" ? "paid" : "unpaid",
    }, items);

    res.status(201).json(bill);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch("/:id/status", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid bill id." });
    const { status } = req.body;
    if (status !== "paid" && status !== "unpaid") {
      return res.status(400).json({ error: "status must be 'paid' or 'unpaid'." });
    }
    const bill = await storage.updateBillingStatus(id, status);
    if (!bill) return res.status(404).json({ error: "Bill not found." });
    res.json(bill);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
