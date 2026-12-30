import express from "express";
import { storage, type BillItemInput, type BillWithItems } from "../storage";
import { parseIdParam } from "./params";
import { balanceDue, formatPKR } from "@shared/format";

const router = express.Router();

/**
 * Billing ledger.
 *
 * GET    /api/billings                 - list (?status=paid|partial|unpaid|voided|due)
 *        'due' = unpaid + partial (what the dashboard counts)
 * GET    /api/billings/:id            - one bill (invoice view)
 * POST   /api/billings                - create { visitId?, ownerId?, ownerName?,
 *        description?, rxInstructions?, items: [{description, quantity,
 *        unitPrice, inventoryItemId?, unitFactor?}] }
 *        Total computed server-side; linked inventory items auto-deduct stock
 *        in the same transaction (exactly once, guarded by stock_deducted).
 * PATCH  /api/billings/:id/status     - paid | unpaid | void
 * PATCH  /api/billings/:id/payment     - record a payment { amount, method }
 *        (cash | jazzcash | easypaisa | raast | card | bank | other)
 */

const PAYMENT_METHODS = ["cash", "jazzcash", "easypaisa", "raast", "card", "bank", "other"];

async function withOwnerPhone(bill: BillWithItems) {
  const phone = await storage.resolveOwnerContact(bill.ownerId, bill.ownerName, bill.visitId);
  return { ...bill, ownerPhone: phone };
}

router.get("/", async (req, res) => {
  try {
    const rows = await storage.getBillings();
    const status = req.query.status as string | undefined;
    const filtered = status
      ? status === "due"
        ? rows.filter((b) => b.status === "unpaid" || b.status === "partial")
        : rows.filter((b) => b.status === status)
      : rows;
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
    res.json(await withOwnerPhone(bill));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/", async (req, res) => {
  try {
    const body = req.body;
    const rawItems = Array.isArray(body?.items) ? body.items : [];

    const items: BillItemInput[] = rawItems
      .map((item: any) => {
        const inventoryItemId = Number.parseInt(item?.inventoryItemId, 10);
        const unitFactor = Number.parseFloat(item?.unitFactor);
        return {
          description: String(item?.description ?? "").trim(),
          quantity: Number.parseInt(item?.quantity, 10),
          unitPrice: Number.parseFloat(item?.unitPrice),
          inventoryItemId: Number.isFinite(inventoryItemId) && inventoryItemId > 0 ? inventoryItemId : null,
          unitFactor: Number.isFinite(unitFactor) && unitFactor > 0 ? unitFactor : 1,
        };
      })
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

    // Resolve the owner when possible so the ledger links to the Owners page.
    let ownerId = body.ownerId ? Number.parseInt(body.ownerId, 10) : null;
    let ownerName = body.ownerName ? String(body.ownerName) : null;
    const visitId = body.visitId ? Number.parseInt(body.visitId, 10) : null;

    if (!ownerId && visitId) {
      const visit = await storage.getVisitRecord(visitId);
      if (visit) {
        const animal = await storage.getAnimal(visit.animalId);
        if (animal?.ownerId) ownerId = animal.ownerId;
        if (!ownerName && animal) ownerName = animal.ownerName;
      }
    }
    if (!ownerId && ownerName) {
      const owner = await storage.findOwnerByName(ownerName);
      if (owner) ownerId = owner.id;
    }

    const bill = await storage.createBilling(
      {
        visitId,
        ownerId,
        ownerName,
        description: body.description ? String(body.description) : null,
        rxInstructions: body.rxInstructions ? String(body.rxInstructions) : null,
      },
      items,
    );

    res.status(201).json(await withOwnerPhone(bill));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Mark fully paid / reopen / void (reversible — the payment rows are kept)
router.patch("/:id/status", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid bill id." });
    const { status } = req.body;
    if (!["paid", "unpaid", "void"].includes(status)) {
      return res.status(400).json({ error: "status must be 'paid', 'unpaid' or 'void'." });
    }
    const method = req.body?.method && PAYMENT_METHODS.includes(String(req.body.method))
      ? String(req.body.method)
      : "cash";
    const bill = await storage.updateBillingStatus(id, status, method);
    if (!bill) return res.status(404).json({ error: "Bill not found." });
    res.json(await withOwnerPhone(bill));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Record a (partial) payment against the ledger
router.patch("/:id/payment", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid bill id." });

    const amount = Number.parseFloat(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: "A positive numeric 'amount' is required." });
    }
    const method = req.body?.method && PAYMENT_METHODS.includes(String(req.body.method))
      ? String(req.body.method)
      : "cash";

    const bill = await storage.getBilling(id);
    if (!bill) return res.status(404).json({ error: "Bill not found." });

    const remaining = balanceDue(bill.totalAmount, bill.amountPaid);
    if (amount > remaining + 0.005) {
      return res.status(400).json({ error: `Payment exceeds the balance due (${formatPKR(remaining)}).` });
    }

    const updated = await storage.addBillPayment(id, amount, method);
    if (!updated) return res.status(404).json({ error: "Bill not found." });
    res.json(await withOwnerPhone(updated));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
