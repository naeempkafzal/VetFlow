import { useState, useEffect } from "react";
import type { PageFilter } from "../App";

interface InventoryItem {
  id?: number;
  itemName?: string;
  category?: string | null;
  quantity?: number;
  currentStock?: number;
  unit?: string;
  cost?: number;
  lowStockThreshold?: number;
  initialStock?: number;
  // New fields from Forecast
  status?: string;
  predictedEmptyDate?: string;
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

const isLow = (item: InventoryItem) =>
  (item.quantity ?? 0) < (item.lowStockThreshold ?? 10);

const Inventory = ({
  language,
  filter,
  onNavigate,
}: {
  language: string;
  filter: PageFilter;
  onNavigate: (page: string, filter?: PageFilter) => void;
}) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [form, setForm] = useState({
    itemName: "",
    quantity: 0,
    cost: 0,
    lowStockThreshold: 10,
  });
  const [forecast, setForecast] = useState<any>(null);
  const [error, setError] = useState("");

  const lowOnly = filter.scope === "low";

  useEffect(() => {
    fetch("/api/inventory")
      .then(async (res) => { if (!res.ok) throw new Error((await res.json()).error || "Unable to load inventory."); return res.json(); })
      .then(setInventory)
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load inventory."));
  }, []);

  // Helper: Fetch Forecast
  const fetchForecast = (id: number) => {
    fetch(`/api/inventory/forecast/${id}`)
      .then((res) => res.json())
      .then((data) => setForecast(data))
      .catch((err) => console.error("Forecast error", err));
  };

  const handleSubmit = async () => {
    if (!form.itemName || form.quantity <= 0 || form.cost <= 0) {
      setError(t("Please fill all fields correctly", "براہ کرم تمام فیلڈز صحیح طریقے سے بھریں"));
      return;
    }
    setError("");

    const payload = {
      itemName: form.itemName,
      quantity: parseInt(form.quantity.toString()),
      cost: parseFloat(form.cost.toString()),
      lowStockThreshold: parseInt(form.lowStockThreshold.toString()),
    };

    try {
      const created = await fetch("/api/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      });
      if (!created.ok) throw new Error((await created.json()).error || "Unable to add inventory item.");
      const refreshed = await fetch("/api/inventory");
      if (!refreshed.ok) throw new Error("Item was added, but inventory could not be refreshed.");
      setInventory(await refreshed.json());
      setForm({ itemName: "", quantity: 0, cost: 0, lowStockThreshold: 10 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to add inventory item.");
    }
  };

  const handleDeduct = (id: number) => {
    const amount = prompt(t("Enter amount to deduct (purchase units):", "کتنے یونٹ کم کریں:"));
    if (!amount) return;
    fetch(`/api/inventory/deduct/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: parseInt(amount) }),
    })
      .then(async (res) => {
        if (!res.ok) {
          alert((await res.json()).error || "Failed to deduct");
          return null;
        }
        return res.json();
      })
      .then((updatedItem) => {
        if (updatedItem) setInventory((inv) => inv.map((item) => (item.id === id ? updatedItem : item)));
      });
  };

  // Queue: low-stock first; when drilled down from the dashboard, only low items.
  const decorated = inventory
    .map((item) => ({ item, low: isLow(item) }))
    .sort((a, b) => Number(b.low) - Number(a.low));
  const shown = lowOnly ? decorated.filter((d) => d.low) : decorated;
  const lowCount = inventory.filter(isLow).length;

  return (
    <div style={{ maxWidth: "1280px", margin: "0 auto", padding: "16px" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", color: "#f1f5f9", marginBottom: "8px" }}>
        {t("Inventory Management", "انوینٹری مینجمنٹ")}
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "24px" }}>
        {t(
          "Stock linked to a bill line is deducted automatically when the bill is saved — manual deduction is only for breakage/expiry.",
          "بل کی سطر سے منسلک اسٹاک بل محفوظ ہوتے ہی خود کم ہو جاتا ہے — دستی کم کرنا صرف ضیاع/میعاد ختم ہونے کے لیے ہے۔",
        )}
        {lowCount > 0 && <strong style={{ color: "#fbbf24" }}> · {lowCount} {t("low on stock", "کم اسٹاک")}</strong>}
      </p>
      {error && <p role="alert" style={{ color: "#fecaca", padding: 12, background: "#7f1d1d", borderRadius: 8 }}>{error}</p>}

      {lowOnly && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "12px 16px", backgroundColor: "#422006", border: "1px solid #854d0e", borderRadius: "8px", marginBottom: "16px" }}>
          <span style={{ color: "#fbbf24", fontSize: "14px" }}>
            ⚠️ {t("Showing low-stock items only", "صرف کم اسٹاک آئٹمز")}
          </span>
          <button onClick={() => onNavigate("/inventory")} style={btn("#334155")}>
            ✕ {t("Show all", "سب دکھائیں")}
          </button>
        </div>
      )}

      {/* AI Forecasting Card */}
      {forecast && (
        <div style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: `2px solid ${forecast.status === "CRITICAL" ? "#dc2626" : "#2563eb"}`, marginBottom: "24px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: "600", marginBottom: "8px", color: "#f1f5f9" }}>
            🤖 {t("AI Forecast", "AI پیشگوئی")}: {forecast.itemName}
          </h2>
          <div style={{ display: "grid", gap: "12px" }}>
            <p style={{ color: "#cbd5e1" }}>
              {t("Current Stock", "موجودہ اسٹاک")}: <strong>{forecast.currentStock}</strong>
            </p>
            <p style={{ color: "#cbd5e1" }}>
              {t("Predicted Empty Date", "اگرا خالی ہونے کی تاریخ")}: <strong style={{ color: forecast.status === "CRITICAL" ? "#dc2626" : "inherit" }}>{forecast.predictedEmptyDate}</strong>
            </p>
          </div>
          <button onClick={() => setForecast(null)} style={{ padding: "4px 8px", border: "1px solid #334155", borderRadius: "4px", background: "#0f172a", color: "#f1f5f9" }}>
            Close
          </button>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "24px", alignItems: "start" }}>

        {/* Form */}
        <div style={{ backgroundColor: "#1e293b", borderRadius: "8px", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.3)", maxWidth: "448px", padding: "24px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: "600", marginBottom: "16px", color: "#f1f5f9" }}>
            {t("Add Item", "آئٹم شامل کریں")}
          </h2>
          <div style={{ marginBottom: "16px" }}>
            <label style={{ display: "block", fontSize: "14px", fontWeight: "500", color: "#cbd5e1", marginBottom: "4px" }}>
              {t("Item Name:", "اشیاء کا نام:")}
            </label>
            <input type="text" value={form.itemName} onChange={(e) => setForm({ ...form, itemName: e.target.value })} style={inputStyle} />
          </div>
          <div style={{ marginBottom: "16px" }}>
            <label style={{ display: "block", fontSize: "14px", fontWeight: "500", color: "#cbd5e1", marginBottom: "4px" }}>
              {t("Quantity:", "مقدار:")}
            </label>
            <input type="number" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: parseInt(e.target.value) || 0 })} style={inputStyle} />
          </div>
          <div style={{ marginBottom: "16px" }}>
            <label style={{ display: "block", fontSize: "14px", fontWeight: "500", color: "#cbd5e1", marginBottom: "4px" }}>
              {t("Cost (PKR):", "قیمت (PKR):")}
            </label>
            <input type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: parseFloat(e.target.value) || 0 })} style={inputStyle} />
          </div>
          <div style={{ marginBottom: "16px" }}>
            <label style={{ display: "block", fontSize: "14px", fontWeight: "500", color: "#cbd5e1", marginBottom: "4px" }}>
              {t("Low Stock Threshold:", "کم اسٹاک کی حد:")}
            </label>
            <input type="number" value={form.lowStockThreshold} onChange={(e) => setForm({ ...form, lowStockThreshold: parseInt(e.target.value) || 10 })} style={inputStyle} />
          </div>
          <button onClick={handleSubmit} style={{ width: "100%", padding: "8px 16px", backgroundColor: "#2563eb", color: "#fff", borderRadius: "4px", border: "none", fontSize: "14px", fontWeight: "500", cursor: "pointer", transition: "background-color 0.2s" }} onMouseOver={(e) => (e.currentTarget.style.backgroundColor = "#1d4ed8")} onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "#2563eb")}>
            {t("Add Item", "آئٹم شامل کریں")}
          </button>
        </div>

        {/* List (low-stock items queued first) */}
        <ul style={{ marginTop: "24px", display: "flex", flexDirection: "column", gap: "16px", listStyle: "none", padding: 0 }}>
          {shown.length === 0 ? (
            <li style={{ color: "#cbd5e1", padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px" }}>
              {lowOnly
                ? t("No low-stock items right now. ✅", "ابھی کوئی کم اسٹاک آئٹم نہیں۔ ✅")
                : t("No inventory items found.", "کوئی انوینٹری آئٹم نہیں ملی۔")}
            </li>
          ) : (
            shown.map(({ item, low }) => (
              <li
                key={item.id}
                style={{
                  padding: "16px",
                  borderRadius: "8px",
                  boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.3)",
                  backgroundColor: "#1e293b",
                  border: `1px solid ${low ? "#854d0e" : "#334155"}`,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "16px",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                    <span style={{ color: "#f1f5f9", fontWeight: "600", fontSize: "16px" }}>{item.itemName || t("Unknown", "نامعلوم")}</span>
                    <span style={{ fontSize: "12px", color: "#64748b" }}>ID: {item.id}</span>
                    {item.unit && (
                      <span style={{ fontSize: "11px", color: "#94a3b8", backgroundColor: "#0f172a", padding: "2px 8px", borderRadius: "10px" }}>
                        {t("unit", "یونٹ")}: {item.unit}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "16px", fontSize: "14px", color: "#cbd5e1", flexWrap: "wrap" }}>
                    <span>
                      {t("Qty:", "مقدار:")} <strong style={{ color: low ? "#fbbf24" : "#f1f5f9" }}>{item.quantity || 0}</strong>
                    </span>
                    <span>{t("Cost:", "قیمت:")} <strong>{item.cost || 0} PKR</strong></span>
                    <span>{t("Threshold:", "حد:")} <strong>{item.lowStockThreshold || 10}</strong></span>
                  </div>
                  {low && (
                    <span style={{ color: "#fbbf24", fontWeight: "600", fontSize: "13px", display: "inline-block", marginTop: "8px", backgroundColor: "#422006", padding: "4px 8px", borderRadius: "4px" }}>
                      ⚠️ {t("Low Stock — reorder soon", "کم اسٹاک — جلد آرڈر کریں")}
                    </span>
                  )}
                </div>

                {/* Actions */}
                <div style={{ display: "flex", gap: "8px" }}>
                  <button onClick={() => fetchForecast(item.id!)} style={{ padding: "6px 12px", backgroundColor: "#3b82f6", color: "white", borderRadius: "4px", fontSize: "12px", border: "none", cursor: "pointer" }}>
                    🤖 {t("Forecast", "پیشگوئی")}
                  </button>
                  <button onClick={() => handleDeduct(item.id!)} style={{ padding: "6px 12px", backgroundColor: "#f97316", color: "white", borderRadius: "4px", fontSize: "12px", border: "none", cursor: "pointer" }}>
                    ➖ {t("Manual deduct", "دستی کم")}
                  </button>
                </div>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
};

export default Inventory;
