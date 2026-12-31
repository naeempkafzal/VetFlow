/**
 * Shared formatting engine — single source of truth for phone normalization,
 * PKR money formatting, VF-XXXX bill numbers, locale-safe dates and receipt
 * text. Imported by BOTH the server and the client (no Node-only APIs here).
 */

// ---------------------------------------------------------------------------
// Phone numbers (Pakistani) + WhatsApp deep links
// ---------------------------------------------------------------------------

/**
 * Normalizes a phone number to the digits-only international form WhatsApp
 * expects. Understands Pakistani conventions:
 *   "+92 3XX XXXXXXX", "03XX XXXXXXX", "00...", "3XXXXXXXXX" -> normalized international digits
 * Returns null when the input cannot be used as a phone number.
 */
export function normalizePkPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("00")) digits = digits.slice(2); // international prefix
  if (digits.startsWith("92")) {
    // already international — validate length
    return digits.length >= 10 && digits.length <= 15 ? digits : null;
  }
  if (digits.startsWith("0")) {
    // local form 03xx xxxxxxx (11 digits) -> 923xx...
    if (digits.length === 11) return `92${digits.slice(1)}`;
    return null;
  }
  if (digits.length === 10) return `92${digits}`; // missing country code
  if (digits.length >= 11 && digits.length <= 15) return digits; // other international
  return null;
}

/** Builds a wa.me deep link that opens WhatsApp with the message pre-filled. */
export function whatsappLink(rawPhone: string, message: string): string | null {
  const phone = normalizePkPhone(rawPhone);
  if (!phone) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

/** A wa.me share link WITHOUT a recipient — lets the user pick any chat. */
export function whatsappShareLink(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

// ---------------------------------------------------------------------------
// Money / bill numbers / dates
// ---------------------------------------------------------------------------

/** Formats a number as Pakistani Rupees, e.g. 1550 -> "PKR 1,550". */
export function formatPKR(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? parseFloat(value) : (value ?? 0);
  return `PKR ${Math.round((Number.isFinite(n) ? n : 0)).toLocaleString("en-PK")}`;
}

/** Sequential bill number, e.g. 12 -> "VF-0012". */
export function formatBillNumber(id: number): string {
  return `VF-${String(id).padStart(4, "0")}`;
}

/** Locale-safe short date, e.g. "30 Dec 2026". */
export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Locale-safe date + time, e.g. "Wed, 30 Dec 2026, 11:00". */
export function formatDateTime(value: Date | string | null | undefined): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// ---------------------------------------------------------------------------
// Bill status math (single source of truth for PAID / PARTIAL / UNPAID / VOID)
// ---------------------------------------------------------------------------

export type BillStatus = "paid" | "partial" | "unpaid" | "voided";

const num = (v: number | string | null | undefined): number => {
  const n = typeof v === "string" ? parseFloat(v) : (v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** Balance still owed on a bill: total - amountPaid, floored at 0. */
export function balanceDue(totalAmount: number | string, amountPaid: number | string | null | undefined): number {
  return Math.max(0, num(totalAmount) - num(amountPaid));
}

/** Computes the effective status from the ledger amounts (never trust a stale column). */
export function computeBillStatus(
  totalAmount: number | string,
  amountPaid: number | string | null | undefined,
  voided?: Date | string | null,
): BillStatus {
  if (voided) return "voided";
  const total = num(totalAmount);
  const paid = num(amountPaid);
  if (paid >= total - 0.005) return "paid";
  return paid > 0.005 ? "partial" : "unpaid";
}

/** Money as a 2-decimal string (matches the NUMERIC(10,2) column format). */
export function money(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

// ---------------------------------------------------------------------------
// WhatsApp text receipt (no OS screenshots needed — pure text)
// ---------------------------------------------------------------------------

export interface ReceiptPaymentDetails {
  jazzcash?: string;
  easypaisa?: string;
  iban?: string;
  phone?: string;
}

export interface ReceiptBill {
  id: number;
  ownerName?: string | null;
  description?: string | null;
  totalAmount: string;
  amountPaid?: string | null;
  status?: string;
  createdAt?: string | Date | null;
  rxInstructions?: string | null;
  items?: { description: string; quantity: number; unitPrice: string }[];
  payments?: { amount: string; method: string }[] | null;
}

/** Builds the plain-text WhatsApp receipt for a bill. */
export function buildReceiptText(
  bill: ReceiptBill,
  clinicName = "",
  paymentDetails?: ReceiptPaymentDetails | null,
): string {
  const lines: string[] = [];
  const configuredClinic = clinicName.trim();
  if (configuredClinic) lines.push(`🧾 ${configuredClinic}`);
  lines.push(`Bill ${formatBillNumber(bill.id)} · ${formatDate(bill.createdAt ?? new Date())}`);
  if (bill.ownerName) lines.push(`Billed to: ${bill.ownerName}`);
  if (bill.description) lines.push(`For: ${bill.description}`);
  lines.push("");
  for (const item of bill.items ?? []) {
    lines.push(`• ${item.description} ×${item.quantity} — ${formatPKR(parseFloat(item.unitPrice))} each`);
  }
  lines.push("");
  lines.push(`Total: ${formatPKR(bill.totalAmount)}`);
  const paid = num(bill.amountPaid);
  const balance = balanceDue(bill.totalAmount, bill.amountPaid);
  if (paid > 0) lines.push(`Paid: ${formatPKR(paid)}`);
  if (balance > 0) lines.push(`Balance due: ${formatPKR(balance)}`);
  if (bill.rxInstructions) {
    lines.push("");
    lines.push(`💊 Rx: ${bill.rxInstructions}`);
  }
  const pd = paymentDetails ?? {};
  const pdLines = [
    pd.jazzcash ? `JazzCash: ${pd.jazzcash}` : null,
    pd.easypaisa ? `Easypaisa: ${pd.easypaisa}` : null,
    pd.iban ? `IBAN: ${pd.iban}` : null,
    pd.phone ? `Contact: ${pd.phone}` : null,
  ].filter(Boolean);
  if (pdLines.length) {
    lines.push("");
    lines.push("Payment options:");
    lines.push(...(pdLines as string[]));
  }
  lines.push("");
  lines.push(`Thank you for visiting.${configuredClinic ? ` — ${configuredClinic}` : ""}`);
  return lines.join("\n");
}
