import { useState, useEffect } from "react";

interface BillItem {
  id: number;
  billId: number;
  description: string;
  quantity: number;
  unitPrice: string;
}

interface Bill {
  id: number;
  visitId?: number | null;
  ownerName?: string | null;
  description?: string | null;
  totalAmount: string;
  status: string; // 'unpaid' | 'paid'
  createdAt?: string;
  items?: BillItem[];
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
}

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
}

const emptyLine: LineInput = { description: "", quantity: 1, unitPrice: 0 };

const pkr = (n: number) => `PKR ${n.toLocaleString("en-PK")}`;

const Billing = ({ language }: { language: string }) => {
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
  const [lines, setLines] = useState<LineInput[]>([{ ...emptyLine }]);

  // Invoice view
  const [invoice, setInvoice] = useState<Bill | null>(null);
  const [clinicName, setClinicName] = useState(
    () => localStorage.getItem("vetflow-clinic") || "VetFlow Veterinary Clinic",
  );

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

  const addFromStock = () => {
    const first = inventory.find(
      (i) => i.itemName && !lines.some((l) => l.description === i.itemName),
    );
    if (first) {
      setLines((cur) => [
        ...cur.slice(0, -1),
        { description: first.itemName!, quantity: 1, unitPrice: parseFloat(first.cost || "0") },
        { ...emptyLine },
      ]);
    }
  };

  const saveBill = async () => {
    setError(null);
    const valid = lines.filter(
      (l) => l.description.trim() && l.quantity > 0 && l.unitPrice >= 0,
    );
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
          items: valid,
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed to save bill");
      const bill: Bill = await res.json();
      setOwnerName("");
      setDescription("");
      setVisitId("");
      setLines([{ ...emptyLine }]);
      await load();
      setInvoice(bill);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const markStatus = async (id: number, status: string) => {
    await fetch(`/api/billings/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await load();
    setInvoice((cur) => (cur && cur.id === id ? { ...cur, status } : cur));
  };

  const saveClinic = (value: string) => {
    setClinicName(value);
    localStorage.setItem("vetflow-clinic", value);
  };

  const unpaid = bills.filter((b) => b.status !== "paid").length;

  // ---------------------------------------------------------------- invoice view
  if (invoice) {
    const invoiceTotal = parseFloat(invoice.totalAmount);
    return (
      <div style={{ padding: "32px 16px", maxWidth: "800px", margin: "0 auto" }}>
        <div className="no-print" style={{ display: "flex", gap: "8px", marginBottom: "16px", flexWrap: "wrap" }}>
          <button onClick={() => setInvoice(null)} style={btn("#334155")}>
            ← {t("Back to bills", "بلوں پر واپس")}
          </button>
          <button onClick={() => window.print()} style={btn("#2563eb")}>
            🖨 {t("Print / Save as PDF", "پرنٹ / PDF محفوظ کریں")}
          </button>
          {invoice.status !== "paid" ? (
            <button onClick={() => markStatus(invoice.id, "paid")} style={btn("#16a34a")}>
              {t("Mark as PAID", "ادا شدہ نشان لگائیں")}
            </button>
          ) : (
            <button onClick={() => markStatus(invoice.id, "unpaid")} style={btn("#d97706")}>
              {t("Mark as unpaid", "غیر ادا شدہ کریں")}
            </button>
          )}
        </div>

        <div id="print-area" style={{ backgroundColor: "#fff", color: "#111", borderRadius: "8px", padding: "32px" }}>
          <div style={{ textAlign: "center", marginBottom: "24px" }}>
            <h1 style={{ margin: 0, fontSize: "24px", color: "#111" }}>{clinicName}</h1>
            <input
              className="no-print"
              value={clinicName}
              onChange={(e) => saveClinic(e.target.value)}
              placeholder={t("Your clinic name (saved for next time)", "آپ کے کلینک کا نام (اگلی بار کے لیے محفوظ)")}
              style={{ marginTop: "8px", padding: "4px 8px", border: "1px solid #cbd5e1", borderRadius: "4px", fontSize: "12px", textAlign: "center", width: "80%" }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "16px", fontSize: "14px", color: "#111" }}>
            <div>
              <strong>{t("Bill No:", "بل نمبر:")}</strong> VF-{String(invoice.id).padStart(4, "0")}
              <br />
              <strong>{t("Date:", "تاریخ:")}</strong>{" "}
              {invoice.createdAt ? new Date(invoice.createdAt).toLocaleDateString("en-GB") : new Date().toLocaleDateString("en-GB")}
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
                  <td style={{ padding: "8px 4px", fontSize: "14px", textAlign: "right" }}>{pkr(parseFloat(item.unitPrice))}</td>
                  <td style={{ padding: "8px 4px", fontSize: "14px", textAlign: "right" }}>
                    {pkr(item.quantity * parseFloat(item.unitPrice))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div style={{ textAlign: "right", fontSize: "16px", marginBottom: "8px", color: "#111" }}>
            <strong>{t("Total:", "کل رقم:")}</strong> {pkr(invoiceTotal)}
          </div>
          <div style={{ textAlign: "right", marginBottom: "24px" }}>
            <span
              style={{
                fontSize: "14px",
                fontWeight: "bold",
                padding: "4px 12px",
                borderRadius: "4px",
                border: invoice.status === "paid" ? "2px solid #16a34a" : "2px solid #dc2626",
                color: invoice.status === "paid" ? "#16a34a" : "#dc2626",
              }}
            >
              {invoice.status === "paid" ? t("PAID", "ادا شدہ") : t("UNPAID", "غیر ادا شدہ")}
            </span>
          </div>

          <p style={{ fontSize: "12px", color: "#555", textAlign: "center" }}>
            {t("Thank you for visiting.", "تشریف آوری کا شکریہ۔")} · VetFlow
          </p>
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
        {t("Create bills for visits, print them or screenshot into WhatsApp, and track who has paid.", "وزٹوں کے بل بنائیں، پرنٹ کریں یا واٹس ایپ پر بھیجیں، اور ادائیگی کا ریکارڈ رکھیں۔")}
        {unpaid > 0 && (
          <strong style={{ color: "#fbbf24" }}> · {unpaid} {t("unpaid", "غیر ادا شدہ")}</strong>
        )}
      </p>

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
                  #{v.id} — {animalName(v.animalId)} · {v.visitDate ? new Date(v.visitDate).toLocaleDateString("en-GB") : ""}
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
          <label style={labelStyle}>{t("Line items:", "اشاریاں:")}</label>
        </div>
        {lines.map((line, index) => (
          <div key={index} style={{ display: "grid", gridTemplateColumns: "1fr 90px 120px 110px 40px", gap: "8px", marginBottom: "8px", alignItems: "center" }}>
            <input
              type="text"
              list="inventory-items"
              value={line.description}
              onChange={(e) => {
                const picked = inventory.find((i) => i.itemName === e.target.value);
                setLine(index, { description: e.target.value, unitPrice: picked ? parseFloat(picked.cost || "0") : line.unitPrice });
              }}
              placeholder={t("Medicine / consultation…", "دوا / مشاورت…")}
              style={inputStyle}
            />
            <input
              type="number"
              min="1"
              value={line.quantity}
              onChange={(e) => setLine(index, { quantity: parseInt(e.target.value) || 1 })}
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
        ))}
        <datalist id="inventory-items">
          {inventory.map((i) => (
            <option key={i.id} value={i.itemName || ""} />
          ))}
        </datalist>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
          <button onClick={() => setLines((cur) => [...cur, { ...emptyLine }])} style={btn("#334155")}>
            + {t("Add line", "سطر شامل کریں")}
          </button>
          <button onClick={addFromStock} style={btn("#334155")}>
            + {t("Add from stock", "اسٹاک سے شامل کریں")}
          </button>
          <button
            onClick={() => setLines((cur) => [...cur.slice(0, -1), { description: t("Consultation", "مشاورت"), quantity: 1, unitPrice: 500 }, { ...emptyLine }])}
            style={btn("#334155")}
          >
            + {t("Consultation (500)", "مشاورت (500)")}
          </button>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
          <span style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9" }}>
            {t("Total:", "کل:")} {pkr(total)}
          </span>
          <button onClick={saveBill} style={{ ...btn("#2563eb"), padding: "10px 24px", fontSize: "14px" }}>
            {t("Save & show invoice", "محفوظ کریں اور بل دکھائیں")}
          </button>
        </div>
      </div>

      {/* Bills list */}
      <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
        {t("Bills", "بل")} ({bills.length})
      </h2>
      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {bills.length === 0 ? (
          <div style={{ color: "#94a3b8", padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", textAlign: "center" }}>
            {t("No bills yet.", "ابھی کوئی بل نہیں۔")}
          </div>
        ) : (
          bills.map((bill) => (
            <div key={bill.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", padding: "14px 16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155" }}>
              <div>
                <span style={{ fontSize: "15px", fontWeight: "600", color: "#f1f5f9" }}>
                  VF-{String(bill.id).padStart(4, "0")} · {bill.ownerName || "—"}
                </span>
                {bill.description && (
                  <span style={{ fontSize: "13px", color: "#94a3b8", marginLeft: "8px" }}>{bill.description}</span>
                )}
                <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                  {bill.createdAt ? new Date(bill.createdAt).toLocaleDateString("en-GB") : ""} ·{" "}
                  {(bill.items || []).length} {t("items", "اشاریاں")}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span style={{ fontSize: "15px", fontWeight: "600", color: "#f1f5f9" }}>{pkr(parseFloat(bill.totalAmount))}</span>
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: "600",
                    padding: "2px 8px",
                    borderRadius: "10px",
                    backgroundColor: bill.status === "paid" ? "#0d3a1c" : "#422006",
                    color: bill.status === "paid" ? "#4ade80" : "#fbbf24",
                  }}
                >
                  {bill.status === "paid" ? t("PAID", "ادا شدہ") : t("UNPAID", "غیر ادا شدہ")}
                </span>
                <button onClick={() => setInvoice(bill)} style={btn("#2563eb")}>
                  {t("Invoice", "بل")}
                </button>
                {bill.status !== "paid" && (
                  <button onClick={() => markStatus(bill.id, "paid")} style={btn("#16a34a")}>
                    {t("Mark paid", "ادا شدہ")}
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default Billing;
