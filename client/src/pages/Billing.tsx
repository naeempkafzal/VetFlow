import { useState, useEffect } from "react";
import type { PageFilter } from "../App";
import {
  formatPKR,
  formatBillNumber,
  formatDate,
  balanceDue,
  computeBillStatus,
  buildReceiptText,
  whatsappLink,
  whatsappShareLink,
  type ReceiptPaymentDetails,
} from "@/lib/whatsapp";

interface BillItem {
  id: number;
  billId: number;
  description: string;
  quantity: number;
  unitPrice: string;
  inventoryItemId?: number | null;
  unitFactor?: string;
}

interface BillPayment {
  id: number;
  amount: string;
  method: string;
  paidAt: string;
  voidedAt?: string | null;
}

interface Bill {
  id: number;
  visitId?: number | null;
  ownerId?: number | null;
  ownerName?: string | null;
  ownerPhone?: string | null;
  description?: string | null;
  totalAmount: string;
  amountPaid?: string | null;
  paymentMethod?: string | null;
  rxInstructions?: string | null;
  status?: string;
  voidedAt?: string | null;
  createdAt?: string;
  items?: BillItem[];
  payments?: BillPayment[];
  balanceDue?: string;
  billNumber?: string;
}

interface Visit {
  id?: number;
  animalId?: number;
  visitDate?: string;
  diagnosis?: string;
}

interface Animal {
  id?: number;
  name?: string;
  species?: string;
  ownerName?: string;
}

interface InventoryItem {
  id?: number;
  itemName?: string;
  cost?: string;
  unit?: string | null;
  dispenseUnit?: string | null;
  unitFactor?: string | null;
}

const PAYMENT_METHODS: { value: string; label: string }[] = [
  { value: "cash", label: "💵 Cash" },
  { value: "jazzcash", label: "📱 JazzCash" },
  { value: "easypaisa", label: "📲 Easypaisa" },
  { value: "raast", label: "🏦 Raast" },
  { value: "card", label: "💳 Card" },
  { value: "bank", label: "🏛 Bank transfer" },
  { value: "other", label: " Other" },
];

const inputStyle: React.CSSProperties = {
  marginTop: "4px",
  padding: "8px",
  width: "100%",
  border: "1px solid #334155",
  borderRadius: "4px",
  fontSize: "14px",
  backgroundColor: "#0f172a",
  color: "#f1f5f9",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "14px",
  fontWeight: "500",
  color: "#cbd5e1",
};

const btn = (bg: string): React.CSSProperties => ({
  padding: "8px 14px",
  borderRadius: "6px",
  border: "none",
  fontSize: "13px",
  fontWeight: "500",
  cursor: "pointer",
  backgroundColor: bg,
  color: "#fff",
});

interface LineInput {
  description: string;
  quantity: number;
  unitPrice: number;
  inventoryItemId: number | null;
  unitFactor: number;
}

const emptyLine: LineInput = { description: "", quantity: 1, unitPrice: 0, inventoryItemId: null, unitFactor: 1 };

const statusBadge = (bill: Bill) => {
  const status = bill.status ?? computeBillStatus(bill.totalAmount, bill.amountPaid ?? "0", bill.voidedAt);
  const styles: Record<string, { bg: string; fg: string; en: string; ur: string }> = {
    paid: { bg: "#0d3a1c", fg: "#4ade80", en: "PAID", ur: "ادا شدہ" },
    partial: { bg: "#422006", fg: "#fbbf24", en: "PARTIAL", ur: "جزوی" },
    unpaid: { bg: "#422006", fg: "#fbbf24", en: "UNPAID", ur: "غیر ادا شدہ" },
    voided: { bg: "#334155", fg: "#94a3b8", en: "VOIDED", ur: "منسوخ" },
  };
  return { status, style: styles[status] ?? styles.unpaid };
};

const Billing = ({
  language,
  filter,
  onNavigate,
}: {
  language: string;
  filter: PageFilter;
  onNavigate: (page: string, filter?: PageFilter) => void;
}) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [bills, setBills] = useState<Bill[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Create form
  const [ownerName, setOwnerName] = useState("");
  const [description, setDescription] = useState("");
  const [visitId, setVisitId] = useState("");
  const [rxInstructions, setRxInstructions] = useState("");
  const [lines, setLines] = useState<LineInput[]>([{ ...emptyLine }]);

  // Invoice view
  const [invoice, setInvoice] = useState<Bill | null>(null);
  const [clinic, setClinic] = useState(() => localStorage.getItem("vetflow-clinic") || "VetFlow Veterinary Clinic");
  const [payDetails, setPayDetails] = useState<ReceiptPaymentDetails>(() =>
    JSON.parse(localStorage.getItem("vetflow-payments") || "{}"),
  );

  // Per-bill inline "record payment" panel
  const [payPanel, setPayPanel] = useState<{ billId: number; amount: string; method: string } | null>(null);

  const unpaidOnly = filter.scope === "unpaid";

  const saveClinic = (value: string) => {
    setClinic(value);
    localStorage.setItem("vetflow-clinic", value);
  };
  const savePayDetails = (next: ReceiptPaymentDetails) => {
    setPayDetails(next);
    localStorage.setItem("vetflow-payments", JSON.stringify(next));
  };

  const load = async () => {
    try {
      const [billsRes, visitsRes, animalsRes, invRes] = await Promise.all([
        fetch("/api/billings"),
        fetch("/api/visit-records"),
        fetch("/api/records"),
        fetch("/api/inventory"),
      ]);
      if (billsRes.ok) setBills(await billsRes.json());
      if (visitsRes.ok) setVisits(await visitsRes.json());
      if (animalsRes.ok) setAnimals(await animalsRes.json());
      if (invRes.ok) setInventory(await invRes.json());
    } catch (err) {
      console.error("Billing fetch error:", err);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const animalName = (id?: number) => animals.find((a) => a.id === id)?.name || `#${id ?? "?"}`;
  const total = lines.reduce((sum, l) => sum + l.quantity * l.unitPrice, 0);

  const setLine = (index: number, patch: Partial<LineInput>) => {
    setLines((cur) => cur.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const saveBill = async () => {
    setError(null);
    const valid = lines.filter((l) => l.description.trim() && l.quantity > 0 && l.unitPrice >= 0);
    if (valid.length === 0) {
      setError(t("Add at least one line (description, quantity, price).", "کم از کم ایک سطر شامل کریں (تفصیل، تعداد، قیمت)۔"));
      return;
    }
    try {
      const res = await fetch("/api/billings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visitId: visitId ? parseInt(visitId) : undefined,
          ownerName: ownerName || undefined,
          description: description || undefined,
          rxInstructions: rxInstructions || undefined,
          items: valid.map((l) => ({
            description: l.description,
            quantity: l.quantity,
            unitPrice: l.unitPrice,
            inventoryItemId: l.inventoryItemId ?? undefined,
            unitFactor: l.unitFactor,
          })),
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed to save bill");
      const bill: Bill = await res.json();
      setOwnerName("");
      setDescription("");
      setVisitId("");
      setRxInstructions("");
      setLines([{ ...emptyLine }]);
      await load();
      setInvoice(bill);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const markStatus = async (id: number, status: string) => {
    const res = await fetch(`/api/billings/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const updated: Bill = await res.json();
      setBills((cur) => cur.map((b) => (b.id === id ? updated : b)));
      setInvoice((cur) => (cur && cur.id === id ? updated : cur));
    }
  };

  const recordPayment = async () => {
    if (!payPanel) return;
    setError(null);
    const amount = parseFloat(payPanel.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError(t("Enter a valid payment amount.", "درست رقم درج کریں۔"));
      return;
    }
    const res = await fetch(`/api/billings/${payPanel.billId}/payment`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount, method: payPanel.method }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to record payment");
      return;
    }
    setBills((cur) => cur.map((b) => (b.id === payPanel.billId ? data : b)));
    setInvoice((cur) => (cur && cur.id === payPanel.billId ? data : cur));
    setPayPanel(null);
  };

  /** Share the text receipt via WhatsApp (owner phone when known). */
  const shareReceipt = async (bill: Bill) => {
    const full = bill.items ? bill : await fetch(`/api/billings/${bill.id}`).then((r) => r.json());
    const text = buildReceiptText(full, clinic, payDetails);
    const link = whatsappLink(full.ownerPhone ?? "", text);
    window.open(link ?? whatsappShareLink(text), "_blank");
  };

  const dueCount = bills.filter((b) => b.status === "unpaid" || b.status === "partial").length;
  const shownBills = unpaidOnly ? bills.filter((b) => b.status === "unpaid" || b.status === "partial") : bills;

  // ---------------------------------------------------------------- invoice view
  if (invoice) {
    const { status, style } = statusBadge(invoice);
    const invoiceTotal = parseFloat(invoice.totalAmount);
    const paid = parseFloat(invoice.amountPaid || "0");
    const bal = balanceDue(invoice.totalAmount, invoice.amountPaid || "0");
    const pdLines = [
      payDetails.jazzcash ? `JazzCash: ${payDetails.jazzcash}` : null,
      payDetails.easypaisa ? `Easypaisa: ${payDetails.easypaisa}` : null,
      payDetails.iban ? `IBAN / Bank: ${payDetails.iban}` : null,
      payDetails.phone ? `Contact: ${payDetails.phone}` : null,
    ].filter(Boolean) as string[];

    // Values of the inline record-payment panel, preserving what the user typed
    const panelAmount = payPanel?.billId === invoice.id ? payPanel.amount : String(bal);
    const panelMethod = payPanel?.billId === invoice.id ? payPanel.method : "cash";

    return (
      <div style={{ padding: "32px 16px", maxWidth: "800px", margin: "0 auto" }}>
        <div className="no-print" style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap", alignItems: "center" }}>
          <button onClick={() => setInvoice(null)} style={btn("#334155")}>
            ← {t("Back to bills", "بلوں پر واپس")}
          </button>
          <button onClick={() => window.print()} style={btn("#2563eb")}>
            🖨 {t("Print / Save as PDF", "پرنٹ / PDF محفوظ کریں")}
          </button>
          <button onClick={() => shareReceipt(invoice)} style={btn("#25D366")}>
            💬 {t("Share receipt (WhatsApp)", "رسٹ شیئر کریں (واٹس ایپ)")}
          </button>
          {status !== "paid" && status !== "voided" && (
            <>
              <button onClick={() => markStatus(invoice.id, "paid")} style={btn("#16a34a")}>
                ✓ {t("Mark fully paid", "مکمل ادا شدہ")}
              </button>
              <button onClick={() => markStatus(invoice.id, "void")} style={btn("#7f1d1d")}>
                {t("Void bill", "بل منسوخ")}
              </button>
            </>
          )}
          {status === "paid" && (
            <button onClick={() => markStatus(invoice.id, "unpaid")} style={btn("#d97706")}>
              {t("Reopen", "دوبارہ کھولیں")}
            </button>
          )}
        </div>

        {/* Payment ledger panel (not printed) */}
        <div className="no-print" style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", marginBottom: "16px" }}>
          <h2 style={{ fontSize: "15px", fontWeight: "600", color: "#f1f5f9", margin: "0 0 12px 0" }}>
            {t("Ledger", "کھاتہ")} — {t("paid", "ادا شدہ")} {formatPKR(paid)} / {formatPKR(invoiceTotal)}
          </h2>
          {(invoice.payments ?? []).filter((p) => !p.voidedAt).length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "4px", marginBottom: "12px" }}>
              {(invoice.payments ?? []).filter((p) => !p.voidedAt).map((p) => (
                <div key={p.id} style={{ fontSize: "13px", color: "#cbd5e1" }}>
                  💵 {formatPKR(parseFloat(p.amount))} · {PAYMENT_METHODS.find((m) => m.value === p.method)?.label ?? p.method} · {formatDate(p.paidAt)}
                </div>
              ))}
            </div>
          )}
          {bal > 0 && status !== "voided" && (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "flex-end" }}>
              <div>
                <label style={{ ...labelStyle, fontSize: "12px" }}>{t("Record payment:", "ادائیگی درج کریں:")}</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={payPanel?.billId === invoice.id ? payPanel.amount : String(bal)}
                  onChange={(e) => setPayPanel({ billId: invoice.id, amount: e.target.value, method: panelMethod })}
                  style={{ ...inputStyle, width: "140px" }}
                />
              </div>
              <div>
                <label style={{ ...labelStyle, fontSize: "12px" }}>{t("Method:", "طریقہ:")}</label>
                <select
                  value={panelMethod}
                  onChange={(e) => setPayPanel({ billId: invoice.id, amount: panelAmount, method: e.target.value })}
                  style={{ ...inputStyle, width: "160px" }}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={() => {
                  setPayPanel({ billId: invoice.id, amount: panelAmount, method: panelMethod });
                  // defer so state is set before submit reads it
                  setTimeout(() => recordPayment(), 0);
                }}
                style={btn("#16a34a")}
              >
                {t("Add payment", "ادائیگی شامل کریں")}
              </button>
            </div>
          )}
        </div>

        <div id="print-area" style={{ backgroundColor: "#fff", color: "#111", borderRadius: "8px", padding: "32px" }}>
          <div style={{ textAlign: "center", marginBottom: "24px" }}>
            <h1 style={{ margin: 0, fontSize: "24px", color: "#111" }}>{clinic}</h1>
            <input
              className="no-print"
              value={clinic}
              onChange={(e) => saveClinic(e.target.value)}
              placeholder={t("Your clinic name (saved for next time)", "آپ کے کلینک کا نام (اگلی بار کے لیے محفوظ)")}
              style={{ marginTop: "8px", padding: "4px 8px", border: "1px solid #cbd5e1", borderRadius: "4px", fontSize: "12px", textAlign: "center", width: "80%" }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "16px", fontSize: "14px", color: "#111" }}>
            <div>
              <strong>{t("Bill No:", "بل نمبر:")}</strong> {invoice.billNumber ?? formatBillNumber(invoice.id)}
              <br />
              <strong>{t("Date:", "تاریخ:")}</strong> {formatDate(invoice.createdAt ?? new Date())}
            </div>
            <div style={{ textAlign: "right" }}>
              <strong>{t("Billed to:", "بل برائے:")}</strong> {invoice.ownerName || "—"}
              <br />
              {invoice.description}
            </div>
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "16px", color: "#111" }}>
            <thead>
              <tr style={{ borderBottom: "2px solid #111" }}>
                <th style={{ textAlign: "left", padding: "8px 4px", fontSize: "13px" }}>{t("Description", "تفصیل")}</th>
                <th style={{ textAlign: "center", padding: "8px 4px", fontSize: "13px" }}>{t("Qty", "تعداد")}</th>
                <th style={{ textAlign: "right", padding: "8px 4px", fontSize: "13px" }}>{t("Unit price", "فی قیمت")}</th>
                <th style={{ textAlign: "right", padding: "8px 4px", fontSize: "13px" }}>{t("Amount", "رقم")}</th>
              </tr>
            </thead>
            <tbody>
              {(invoice.items || []).map((item) => (
                <tr key={item.id} style={{ borderBottom: "1px solid #e5e7eb" }}>
                  <td style={{ padding: "8px 4px", fontSize: "14px" }}>{item.description}</td>
                  <td style={{ padding: "8px 4px", fontSize: "14px", textAlign: "center" }}>{item.quantity}</td>
                  <td style={{ padding: "8px 4px", fontSize: "14px", textAlign: "right" }}>{formatPKR(parseFloat(item.unitPrice))}</td>
                  <td style={{ padding: "8px 4px", fontSize: "14px", textAlign: "right" }}>
                    {formatPKR(item.quantity * parseFloat(item.unitPrice))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ textAlign: "right", fontSize: "16px", marginBottom: "4px", color: "#111" }}>
            <strong>{t("Total:", "کل رقم:")}</strong> {formatPKR(invoiceTotal)}
          </div>
          {paid > 0 && (
            <div style={{ textAlign: "right", fontSize: "14px", color: "#111" }}>
              <strong>{t("Paid:", "ادا شدہ:")}</strong> {formatPKR(paid)}
              {invoice.paymentMethod && ` (${PAYMENT_METHODS.find((m) => m.value === invoice.paymentMethod)?.label ?? invoice.paymentMethod})`}
            </div>
          )}
          {bal > 0 && (
            <div style={{ textAlign: "right", fontSize: "14px", color: "#dc2626" }}>
              <strong>{t("Balance due:", "باقی رقم:")}</strong> {formatPKR(bal)}
            </div>
          )}

          {invoice.rxInstructions && (
            <div style={{ marginTop: "16px", padding: "12px", border: "1px dashed #555", borderRadius: "6px", fontSize: "14px", color: "#111" }}>
              <strong>💊 {t("Rx / Dosing instructions:", "دوا کی ہدایات:")}</strong>
              <div style={{ marginTop: "4px", whiteSpace: "pre-wrap" }}>{invoice.rxInstructions}</div>
            </div>
          )}

          <div style={{ marginTop: "16px" }}>
            <span
              style={{
                fontSize: "14px",
                fontWeight: "bold",
                padding: "4px 12px",
                borderRadius: "4px",
                border: `2px solid ${status === "paid" ? "#16a34a" : status === "partial" ? "#d97706" : status === "voided" ? "#94a3b8" : "#dc2626"}`,
                color: status === "paid" ? "#16a34a" : status === "partial" ? "#d97706" : status === "voided" ? "#94a3b8" : "#dc2626",
              }}
            >
              {t(style.en, style.ur)}
            </span>
          </div>

          {/* Clinic payment details footer (rendered on every invoice) */}
          <div style={{ marginTop: "24px", paddingTop: "12px", borderTop: "1px solid #ddd", fontSize: "13px", color: "#111", textAlign: "center" }}>
            {pdLines.length > 0 ? (
              <>
                <strong>{t("Payment options:", "ادائیگی کے طریقے:")}</strong>
                {pdLines.map((l) => (
                  <div key={l}>{l}</div>
                ))}
              </>
            ) : (
              <span className="no-print" style={{ color: "#999", fontSize: "12px" }}>
                {t("Add your JazzCash / Easypaisa / IBAN details below — they print on every invoice.", "نیچے اپنی JazzCash / Easypaisa / IBAN تفصیلات شامل کریں — یہ ہر بل پر چھپیں گی۔")}
              </span>
            )}
            <p style={{ fontSize: "12px", color: "#555", margin: "8px 0 0 0" }}>
              {t("Thank you for visiting.", "تشریف آوری کا شکریہ۔")} · VetFlow
            </p>
          </div>
        </div>

        {/* Editable payment details (persisted, printed on future invoices) */}
        <div className="no-print" style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", marginTop: "16px" }}>
          <h2 style={{ fontSize: "15px", fontWeight: "600", color: "#f1f5f9", margin: "0 0 12px 0" }}>
            ⚙️ {t("Clinic payment details (shown on invoice footer & WhatsApp receipts)", "کلینک کی ادائیگی کی تفصیلات (بل کے آخر میں اور واٹس ایپ رسٹ پر دکھائی جاتی ہیں)")}
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px" }}>
            <div>
              <label style={{ ...labelStyle, fontSize: "12px" }}>JazzCash:</label>
              <input type="text" value={payDetails.jazzcash ?? ""} onChange={(e) => savePayDetails({ ...payDetails, jazzcash: e.target.value || undefined })} placeholder="0300-1234567" style={inputStyle} />
            </div>
            <div>
              <label style={{ ...labelStyle, fontSize: "12px" }}>Easypaisa:</label>
              <input type="text" value={payDetails.easypaisa ?? ""} onChange={(e) => savePayDetails({ ...payDetails, easypaisa: e.target.value || undefined })} placeholder="0300-1234567" style={inputStyle} />
            </div>
            <div>
              <label style={{ ...labelStyle, fontSize: "12px" }}>IBAN / Bank:</label>
              <input type="text" value={payDetails.iban ?? ""} onChange={(e) => savePayDetails({ ...payDetails, iban: e.target.value || undefined })} placeholder="PK36SCBL0000001123456702" style={inputStyle} />
            </div>
            <div>
              <label style={{ ...labelStyle, fontSize: "12px" }}>{t("Contact:", "رابطہ:")}</label>
              <input type="text" value={payDetails.phone ?? ""} onChange={(e) => savePayDetails({ ...payDetails, phone: e.target.value || undefined })} placeholder="0300-1234567" style={inputStyle} />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------- list + create
  return (
    <div style={{ padding: "32px 16px", maxWidth: "1280px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", color: "#f1f5f9", marginBottom: "8px" }}>
        {t("Billing", "بلنگ")}
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "24px" }}>
        {t(
          "Ledger with partial payments, stock-linked items and WhatsApp receipts.",
          "جزوی ادائیگیوں، اسٹاک سے منسلک اشیاء اور واٹس ایپ رسٹوں کے ساتھ کھاتہ۔",
        )}
        {dueCount > 0 && (
          <strong style={{ color: "#fbbf24" }}> · {dueCount} {t("awaiting payment", "ادائیگی کے منتظر")}</strong>
        )}
      </p>

      {unpaidOnly && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "12px 16px", backgroundColor: "#422006", border: "1px solid #854d0e", borderRadius: "8px", marginBottom: "16px" }}>
          <span style={{ color: "#fbbf24", fontSize: "14px" }}>
            💰 {t("Showing bills awaiting payment (unpaid + partial)", "ادائیگی کے منتظر بل دکھائے جا رہے ہیں")}
          </span>
          <button onClick={() => onNavigate("/billing")} style={btn("#334155")}>
            ✕ {t("Show all", "سب دکھائیں")}
          </button>
        </div>
      )}

      {error && (
        <div style={{ padding: "12px 16px", backgroundColor: "#7f1d1d", borderRadius: "8px", color: "#fecaca", marginBottom: "16px" }}>
          ❌ {error}
        </div>
      )}

      {/* Create form */}
      <div style={{ padding: "24px", backgroundColor: "#1e293b", borderRadius: "8px", marginBottom: "32px" }}>
        <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
          {t("New Bill", "نیا بل")}
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "16px", marginBottom: "16px" }}>
          <div>
            <label style={labelStyle}>{t("Link to visit (optional):", "وزٹ سے منسلک کریں (اختیاری):")}</label>
            <select
              value={visitId}
              onChange={(e) => {
                setVisitId(e.target.value);
                const v = visits.find((x) => String(x.id) === e.target.value);
                if (v) {
                  const animal = animals.find((a) => a.id === v.animalId);
                  if (animal?.ownerName) setOwnerName(animal.ownerName);
                  if (v.diagnosis) setDescription(v.diagnosis);
                }
              }}
              style={inputStyle}
            >
              <option value="">{t("No linked visit", "کوئی وزٹ نہیں")}</option>
              {visits.map((v) => (
                <option key={v.id} value={v.id}>
                  #{v.id} — {animalName(v.animalId)} · {formatDate(v.visitDate)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={labelStyle}>{t("Owner name:", "مالک کا نام:")}</label>
            <input type="text" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>{t("Note / diagnosis:", "نوٹ / تشخیص:")}</label>
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} style={inputStyle} />
          </div>
        </div>

        <div style={{ marginBottom: "8px" }}>
          <label style={labelStyle}>
            {t("Line items (pick a stock item to auto-deduct inventory):", "اشاریاں (اسٹاک آئٹم منتخب کریں تو انوینٹری خود کم ہو جائے گی):")}
          </label>
        </div>
        {lines.map((line, index) => {
          const linked = line.inventoryItemId != null
            ? inventory.find((i) => i.id === line.inventoryItemId)
            : undefined;
          return (
            <div key={index} style={{ marginBottom: "8px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 80px 110px 100px 90px 40px", gap: "8px", alignItems: "center" }}>
                <input
                  type="text"
                  list="inventory-items"
                  value={line.description}
                  onChange={(e) => {
                    const picked = inventory.find((i) => i.itemName === e.target.value);
                    setLine(index, {
                      description: e.target.value,
                      unitPrice: picked ? parseFloat(picked.cost || "0") : line.unitPrice,
                      inventoryItemId: picked?.id ?? null,
                      unitFactor: picked ? (parseFloat(picked.unitFactor || "1") || 1) : 1,
                    });
                  }}
                  placeholder={t("Medicine / consultation…", "دوا / مشاورت…")}
                  style={inputStyle}
                />
                <input
                  type="number"
                  min="1"
                  value={line.quantity}
                  onChange={(e) => setLine(index, { quantity: parseInt(e.target.value) || 1 })}
                  title={t("Quantity dispensed", "دی گئی تعداد")}
                  style={inputStyle}
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.unitPrice}
                  onChange={(e) => setLine(index, { unitPrice: parseFloat(e.target.value) || 0 })}
                  style={inputStyle}
                />
                <input
                  type="number"
                  min="0.0001"
                  step="0.0001"
                  value={line.unitFactor}
                  onChange={(e) => setLine(index, { unitFactor: parseFloat(e.target.value) || 1 })}
                  title={t("Stock units deducted per dispensed unit (conversion)", "فی فروخت یونٹ کتنے اسٹاک یونٹ کٹیں گے (تبدیلی)")}
                  style={{ ...inputStyle, color: line.inventoryItemId ? "#93c5fd" : "#64748b" }}
                />
                <span style={{ fontSize: "13px", color: "#94a3b8", textAlign: "right" }}>
                  {(line.quantity * line.unitPrice).toLocaleString()}
                </span>
                <button
                  onClick={() => setLines((cur) => (cur.length > 1 ? cur.filter((_, i) => i !== index) : cur))}
                  style={{ ...btn("#7f1d1d"), padding: "8px 10px" }}
                  title={t("Remove line", "سطر ہٹائیں")}
                >
                  ✕
                </button>
              </div>
              {linked && (
                <div style={{ fontSize: "11px", color: "#38bdf8", marginTop: "2px" }}>
                  📦 {t("Stock-linked:", "اسٹاک سے منسلک:")} {linked.itemName} — {t("bills", "بل ہونے پر")} ×{(line.unitFactor || 1).toString()} {t("units deducted automatically", "یونٹ خودکار کم ہوں گے")}
                </div>
              )}
            </div>
          );
        })}
        <datalist id="inventory-items">
          {inventory.map((i) => (
            <option key={i.id} value={i.itemName || ""} />
          ))}
        </datalist>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
          <button onClick={() => setLines((cur) => [...cur, { ...emptyLine }])} style={btn("#334155")}>
            + {t("Add line", "سطر شامل کریں")}
          </button>
          <button
            onClick={() => {
              const first = inventory.find((i) => i.itemName && !lines.some((l) => l.description === i.itemName));
              if (first) {
                setLines((cur) => [
                  ...cur.slice(0, -1),
                  { description: first.itemName!, quantity: 1, unitPrice: parseFloat(first.cost || "0"), inventoryItemId: first.id ?? null, unitFactor: parseFloat(first.unitFactor || "1") || 1 },
                  { ...emptyLine },
                ]);
              }
            }}
            style={btn("#334155")}
          >
            + {t("Add from stock", "اسٹاک سے شامل کریں")}
          </button>
          <button
            onClick={() => setLines((cur) => [...cur.slice(0, -1), { ...emptyLine, description: t("Consultation", "مشاورت"), unitPrice: 500 }, { ...emptyLine }])}
            style={btn("#334155")}
          >
            + {t("Consultation (500)", "مشاورت (500)")}
          </button>
        </div>

        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>💊 {t("Rx / dosing instructions (printed on the receipt):", "دوا کی ہدایات (رسٹ پر چھپتی ہیں):")}</label>
          <textarea
            value={rxInstructions}
            onChange={(e) => setRxInstructions(e.target.value)}
            placeholder={t("e.g. 1 tablet twice daily for 5 days, after food", "مثلاً: ایک گولی دن میں دو بار، پانچ دن، کھانے کے بعد")}
            rows={2}
            style={{ ...inputStyle, resize: "vertical" }}
          />
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <span style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9" }}>
            {t("Total:", "کل:")} {formatPKR(total)}
          </span>
          <button onClick={saveBill} style={{ ...btn("#2563eb"), padding: "10px 24px", fontSize: "14px" }}>
            {t("Save & show invoice", "محفوظ کریں اور بل دکھائیں")}
          </button>
        </div>
      </div>

      {/* Bills list */}
      <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
        {t("Bills", "بل")} ({shownBills.length})
      </h2>
      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {shownBills.length === 0 ? (
          <div style={{ color: "#94a3b8", padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", textAlign: "center" }}>
            {t("No bills to show.", "کوئی بل نہیں۔")}
          </div>
        ) : (
          shownBills.map((bill) => {
            const { status, style } = statusBadge(bill);
            const bal = bill.balanceDue != null ? parseFloat(bill.balanceDue) : balanceDue(bill.totalAmount, bill.amountPaid || "0");
            const stockLinked = (bill.items ?? []).some((i) => i.inventoryItemId != null);
            return (
              <div key={bill.id} style={{ padding: "14px 16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
                  <div>
                    <span style={{ fontSize: "15px", fontWeight: "600", color: "#f1f5f9" }}>
                      {bill.billNumber ?? formatBillNumber(bill.id)} · {bill.ownerName || "—"}
                    </span>
                    {bill.description && (
                      <span style={{ fontSize: "13px", color: "#94a3b8", marginLeft: "8px" }}>{bill.description}</span>
                    )}
                    <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                      {formatDate(bill.createdAt)} · {(bill.items || []).length} {t("items", "اشاریاں")}
                      {stockLinked && ` · 📦 ${t("stock-deducted", "اسٹاک کم ہوا")}`}
                      {bill.rxInstructions && ` · 💊 Rx`}
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: "14px", fontWeight: "600", color: "#f1f5f9" }}>{formatPKR(parseFloat(bill.totalAmount))}</span>
                    {bal > 0 && parseFloat(bill.amountPaid || "0") > 0 && (
                      <span style={{ fontSize: "12px", color: "#fbbf24" }}>
                        ({formatPKR(parseFloat(bill.amountPaid || "0"))} {t("paid", "ادا")} · {formatPKR(bal)} {t("due", "باقی")})
                      </span>
                    )}
                    <span style={{ fontSize: "11px", fontWeight: "600", padding: "2px 8px", borderRadius: "10px", backgroundColor: style.bg, color: style.fg }}>
                      {t(style.en, style.ur)}
                    </span>
                    <button onClick={() => shareReceipt(bill)} style={btn("#25D366")} title={t("Share receipt on WhatsApp", "واٹس ایپ پر رسٹ بھیجیں")}>
                      💬
                    </button>
                    <button onClick={() => setInvoice(bill)} style={btn("#2563eb")}>
                      {t("Invoice", "بل")}
                    </button>
                    {status !== "paid" && status !== "voided" && (
                      <>
                        <button
                          onClick={() => setPayPanel(payPanel?.billId === bill.id ? null : { billId: bill.id, amount: String(bal), method: "cash" })}
                          style={btn("#0891b2")}
                        >
                          💵 {t("Payment", "ادائیگی")}
                        </button>
                        <button onClick={() => markStatus(bill.id, "paid")} style={btn("#16a34a")}>
                          ✓ {t("Mark paid", "ادا شدہ")}
                        </button>
                      </>
                    )}
                    {status === "paid" && (
                      <button onClick={() => markStatus(bill.id, "unpaid")} style={btn("#d97706")}>
                        {t("Reopen", "دوبارہ کھولیں")}
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline partial-payment panel */}
                {payPanel?.billId === bill.id && (
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "flex-end", marginTop: "12px", padding: "12px", backgroundColor: "#0f172a", borderRadius: "8px" }}>
                    <div>
                      <label style={{ ...labelStyle, fontSize: "12px" }}>{t("Amount received:", "موصول رقم:")}</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={payPanel.amount}
                        onChange={(e) => setPayPanel({ ...payPanel, amount: e.target.value })}
                        style={{ ...inputStyle, width: "140px" }}
                        autoFocus
                      />
                    </div>
                    <div>
                      <label style={{ ...labelStyle, fontSize: "12px" }}>{t("Method:", "طریقہ:")}</label>
                      <select value={payPanel.method} onChange={(e) => setPayPanel({ ...payPanel, method: e.target.value })} style={{ ...inputStyle, width: "170px" }}>
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                      </select>
                    </div>
                    <button onClick={recordPayment} style={btn("#16a34a")}>
                      {t("Record payment", "ادائیگی درج کریں")}
                    </button>
                    <button onClick={() => setPayPanel(null)} style={btn("#334155")}>
                      {t("Cancel", "منسوخ")}
                    </button>
                    <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                      {t("Balance:", "باقی:")} {formatPKR(bal)}
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default Billing;
