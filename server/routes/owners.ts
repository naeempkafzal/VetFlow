import express from "express";
import { storage, type BillWithItems } from "../storage";
import { parseIdParam } from "./params";
import { balanceDue } from "@shared/format";

const router = express.Router();

/**
 * Owners (clients) — the 1 side of the 1-owner-to-many-animals relation.
 *
 * GET    /api/owners        - list owners with animalCount + running balance
 * POST   /api/owners        - register an owner { name, phone?, area? }
 * GET    /api/owners/:id    - one owner with their animals and due bills
 */

router.get("/", async (_req, res) => {
  try {
    const [owners, animals, bills] = await Promise.all([
      storage.getOwners(),
      storage.getAnimals(),
      storage.getBillings(),
    ]);

    const rows = owners.map((owner) => {
      const ownAnimals = animals.filter((a) => a.ownerId === owner.id);
      const dueBills = bills.filter(
        (b) =>
          b.status !== "voided" &&
          b.status !== "paid" &&
          (b.ownerId === owner.id ||
            (b.ownerName ?? "").trim().toLowerCase() === owner.name.trim().toLowerCase()),
      );
      const runningBalance = dueBills.reduce(
        (sum, b) => sum + parseFloat(b.balanceDue || balanceDue(b.totalAmount, b.amountPaid).toFixed(2)),
        0,
      );
      return { ...owner, animalCount: ownAnimals.length, runningBalance: Math.round(runningBalance * 100) / 100 };
    });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post("/", async (req, res) => {
  try {
    const body = req.body ?? {};
    const name = String(body.name ?? "").trim();
    if (!name) return res.status(400).json({ error: "name is required." });

    // Reuse the existing owner when the phone already matches one on file.
    const owner = await storage.findOrCreateOwner(name, body.phone ?? null, body.area ?? null);
    res.status(201).json(owner);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const id = parseIdParam(req.params.id);
    if (id == null) return res.status(400).json({ error: "Invalid owner id." });

    const owner = await storage.getOwner(id);
    if (!owner) return res.status(404).json({ error: "Owner not found." });

    const [animals, bills] = await Promise.all([storage.getAnimals(), storage.getBillings()]);
    const ownAnimals = animals.filter((a) => a.ownerId === id);
    const ownerBills: BillWithItems[] = bills.filter(
      (b) =>
        b.ownerId === id ||
        (b.ownerName ?? "").trim().toLowerCase() === owner.name.trim().toLowerCase(),
    );
    const dueBills = ownerBills.filter((b) => b.status === "unpaid" || b.status === "partial");

    res.json({
      owner,
      animals: ownAnimals,
      bills: ownerBills,
      runningBalance: dueBills.reduce((sum, b) => sum + parseFloat(b.balanceDue), 0),
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
