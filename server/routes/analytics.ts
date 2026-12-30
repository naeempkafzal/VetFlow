import express from "express";
import { storage } from "../storage";
import { balanceDue } from "@shared/format";

const router = express.Router();

/**
 * Monthly practice ledger — the exportable numbers for Analytics.
 *
 * GET /api/analytics/monthly?months=12
 *   -> { months: [{ month: "2026-12", bills, billed, collected, outstanding }], totals }
 *
 * Definitions (single source of truth, mirrored in the Analytics UI):
 *   billed      = Σ totalAmount   of non-voided bills created in the month
 *   collected   = Σ amountPaid    of the same bills
 *   outstanding = Σ (totalAmount - amountPaid) of the same bills (floored at 0)
 * "Matches the ledger" by construction: both this endpoint and the Billing
 * page read from the same /api/billings data.
 */
router.get("/monthly", async (req, res) => {
  try {
    const monthsWanted = Number.parseInt(String(req.query.months ?? "12"), 10) || 12;
    const months = Math.min(Math.max(monthsWanted, 1), 60);

    const bills = (await storage.getBillings()).filter((b) => b.status !== "voided");

    const byMonth = new Map<string, { month: string; bills: number; billed: number; collected: number; outstanding: number }>();
    for (const bill of bills) {
      const created = bill.createdAt ? new Date(bill.createdAt) : new Date();
      const key = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, "0")}`;
      const entry =
        byMonth.get(key) ?? { month: key, bills: 0, billed: 0, collected: 0, outstanding: 0 };
      const total = parseFloat(bill.totalAmount);
      const paid = parseFloat(bill.amountPaid);
      entry.bills += 1;
      entry.billed += total;
      entry.collected += paid;
      entry.outstanding += balanceDue(bill.totalAmount, bill.amountPaid);
      byMonth.set(key, entry);
    }

    const rows = [...byMonth.values()]
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, months);

    const totals = rows.reduce(
      (acc, r) => ({
        bills: acc.bills + r.bills,
        billed: acc.billed + r.billed,
        collected: acc.collected + r.collected,
        outstanding: acc.outstanding + r.outstanding,
      }),
      { bills: 0, billed: 0, collected: 0, outstanding: 0 },
    );

    // Round to 2dp to avoid float artifacts in the export
    const round = (n: number) => Math.round(n * 100) / 100;
    res.json({
      months: rows.map((r) => ({ ...r, billed: round(r.billed), collected: round(r.collected), outstanding: round(r.outstanding) })),
      totals: {
        bills: totals.bills,
        billed: round(totals.billed),
        collected: round(totals.collected),
        outstanding: round(totals.outstanding),
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
