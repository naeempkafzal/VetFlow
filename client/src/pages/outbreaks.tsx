import { useState, useEffect } from "react";
import { whatsappShareLink, formatDate } from "@/lib/whatsapp";

interface Outbreak {
  id?: number;
  disease?: string | null;
  diseaseName?: string | null;
  location?: string | null;
  geoCoordinates?: string | null;
  province?: string | null;
  advisory?: string | null;
  status?: string;
  reportedDate?: string;
  affectedCount?: number | null;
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

const statusColors: Record<string, { bg: string; fg: string; en: string; ur: string }> = {
  active: { bg: "#7f1d1d", fg: "#fca5a5", en: "ACTIVE", ur: "فعال" },
  contained: { bg: "#422006", fg: "#fbbf24", en: "CONTAINED", ur: "قابو میں" },
  resolved: { bg: "#0d3a1c", fg: "#4ade80", en: "RESOLVED", ur: "ختم" },
};

const Outbreaks = ({ language }: { language: string }) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [outbreaks, setOutbreaks] = useState<Outbreak[]>([]);
  const [advisoryLang, setAdvisoryLang] = useState<string>("URDU_SCRIPT");
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [form, setForm] = useState({
    disease: "",
    geoCoordinates: "",
    province: "",
    advisory: "",
  });
  // Server-side filters (status / locality / recency)
  const [filters, setFilters] = useState({ status: "", locality: "", days: "" });

  const load = (params = filters) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set("status", params.status);
    if (params.locality) qs.set("locality", params.locality);
    if (params.days) qs.set("days", params.days);
    const q = qs.toString();
    fetch(`/api/outbreaks${q ? `?${q}` : ""}`)
      .then((res) => res.json())
      .then(setOutbreaks)
      .catch((err) => console.error("Fetch error:", err));
  };

  useEffect(() => {
    load();
    // Default the advisory language to the clinic's configured message language
    fetch("/api/messages/config")
      .then((r) => r.json())
      .then((cfg) => setAdvisoryLang(cfg.language || "URDU_SCRIPT"))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyFilters = (next = filters) => {
    setFilters(next);
    load(next);
  };

  const handleSubmit = () => {
    if (!form.disease || !form.province) {
      alert(t("Please fill disease and locality.", "براہ کرم بیماری اور مقام بھریں۔"));
      return;
    }

    const payload = { ...form, status: "active" };
    fetch("/api/outbreaks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then((response) => {
        if (!response.ok) {
          response.text().then((text) => console.error("Error:", text));
          throw new Error("Failed to save");
        }
        return response.json();
      })
      .then(() => {
        setForm({ disease: "", geoCoordinates: "", province: "", advisory: "" });
        load();
      })
      .catch((err) => console.error("Error adding outbreak:", err));
  };

  const markStatus = async (id: number, status: string) => {
    await fetch(`/api/outbreaks/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    load();
  };

  /** Fetch the formatted advisory and copy it / open a WhatsApp share. */
  const shareAdvisory = async (id: number, mode: "copy" | "whatsapp") => {
    const res = await fetch(`/api/outbreaks/${id}/advisory?lang=${advisoryLang}`);
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Failed to build advisory");
      return;
    }
    if (mode === "copy") {
      try {
        await navigator.clipboard.writeText(data.text);
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 2000);
      } catch {
        window.open(whatsappShareLink(data.text), "_blank");
      }
    } else {
      window.open(whatsappShareLink(data.text), "_blank");
    }
  };

  return (
    <div style={{ maxWidth: "1280px", margin: "0 auto", padding: "16px" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", color: "#f1f5f9", marginBottom: "8px" }}>
        {t("Disease Outbreak Reporting", "بیماری کی وباء کی رپورٹنگ")}
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "24px" }}>
        {t(
          "Filter by status, locality and recency — then share a ready-made advisory with clients on WhatsApp.",
          "حالت، مقام اور وقت کے مطابق فلٹر کریں — اور تیار شدہ مشورہ کلائنٹس کو واٹس ایپ پر بھیجیں۔",
        )}
      </p>

      {/* Filters */}
      <div style={{ padding: "16px", borderRadius: "8px", backgroundColor: "#1e293b", border: "1px solid #334155", marginBottom: "24px", display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "flex-end" }}>
        <div>
          <label style={{ display: "block", fontSize: "13px", fontWeight: "500", color: "#cbd5e1" }}>
            {t("Status:", "حالت:")}
          </label>
          <select value={filters.status} onChange={(e) => applyFilters({ ...filters, status: e.target.value })} style={{ ...inputStyle, width: "150px" }}>
            <option value="">{t("All", "سب")}</option>
            <option value="active">{t("Active", "فعال")}</option>
            <option value="contained">{t("Contained", "قابو میں")}</option>
            <option value="resolved">{t("Resolved", "ختم")}</option>
          </select>
        </div>
        <div style={{ flex: 1, minWidth: "180px" }}>
          <label style={{ display: "block", fontSize: "13px", fontWeight: "500", color: "#cbd5e1" }}>
            {t("Locality:", "مقام:")}
          </label>
          <input
            type="text"
            value={filters.locality}
            onChange={(e) => applyFilters({ ...filters, locality: e.target.value })}
            placeholder={t("e.g., Lahore, Punjab", "مثلاً، لاہور، پنجاب")}
            style={inputStyle}
          />
        </div>
        <div>
          <label style={{ display: "block", fontSize: "13px", fontWeight: "500", color: "#cbd5e1" }}>
            {t("Reported within:", "رپورٹ کب سے:")}
          </label>
          <select value={filters.days} onChange={(e) => applyFilters({ ...filters, days: e.target.value })} style={{ ...inputStyle, width: "150px" }}>
            <option value="">{t("Any time", "کبھی بھی")}</option>
            <option value="7">{t("Last 7 days", "گزشتہ 7 دن")}</option>
            <option value="30">{t("Last 30 days", "گزشتہ 30 دن")}</option>
            <option value="90">{t("Last 90 days", "گزشتہ 90 دن")}</option>
          </select>
        </div>
        <div>
          <label style={{ display: "block", fontSize: "13px", fontWeight: "500", color: "#cbd5e1" }}>
            {t("Advisory language:", "مشورے کی زبان:")}
          </label>
          <select value={advisoryLang} onChange={(e) => setAdvisoryLang(e.target.value)} style={{ ...inputStyle, width: "150px" }}>
            <option value="URDU_SCRIPT">اردو</option>
            <option value="ROMAN_URDU">Roman Urdu</option>
            <option value="ENGLISH">English</option>
          </select>
        </div>
        <button onClick={() => applyFilters({ status: "", locality: "", days: "" })} style={btn("#334155")}>
          ✕ {t("Clear", "صاف کریں")}
        </button>
      </div>

      <div
        style={{
          padding: "24px",
          borderRadius: "8px",
          boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.3)",
          maxWidth: "448px",
          backgroundColor: "#1e293b",
          marginBottom: "24px",
        }}
      >
        <h2 style={{ fontSize: "18px", fontWeight: "600", marginBottom: "16px", color: "#f1f5f9" }}>
          {t("Report New Outbreak", "نئی وباء کی رپورٹ کریں")}
        </h2>

        <div style={{ marginBottom: "16px" }}>
          <label style={{ display: "block", fontSize: "14px", fontWeight: "500", color: "#cbd5e1" }}>
            {t("Disease:", "بیماری:")}
          </label>
          <input
            type="text"
            value={form.disease}
            onChange={(e) => setForm({ ...form, disease: e.target.value })}
            placeholder={t("e.g., Foot and Mouth Disease", "مثلاً، منہ اور کھر کی بیماری")}
            style={inputStyle}
          />
        </div>

        <div style={{ marginBottom: "16px" }}>
          <label style={{ display: "block", fontSize: "14px", fontWeight: "500", color: "#cbd5e1" }}>
            {t("Locality / area:", "مقام / علاقہ:")}
          </label>
          <input
            type="text"
            value={form.province}
            onChange={(e) => setForm({ ...form, province: e.target.value })}
            placeholder={t("e.g., Lahore, Punjab", "مثلاً، لاہور، پنجاب")}
            style={inputStyle}
          />
        </div>

        <div style={{ marginBottom: "16px" }}>
          <label style={{ display: "block", fontSize: "14px", fontWeight: "500", color: "#cbd5e1" }}>
            {t("Geo Coordinates:", "جغرافیائی کوآرڈینیٹس:")}
          </label>
          <input
            type="text"
            value={form.geoCoordinates}
            onChange={(e) => setForm({ ...form, geoCoordinates: e.target.value })}
            placeholder="e.g., 33.6844° N, 73.0479° E"
            style={inputStyle}
          />
        </div>

        <div style={{ marginBottom: "16px" }}>
          <label style={{ display: "block", fontSize: "14px", fontWeight: "500", color: "#cbd5e1" }}>
            {t("Advisory:", "مشورہ:")}
          </label>
          <input
            type="text"
            value={form.advisory}
            onChange={(e) => setForm({ ...form, advisory: e.target.value })}
            placeholder={t("Optional advisory notes", "اختیاری مشورہ نوٹس")}
            style={inputStyle}
          />
        </div>

        <button
          onClick={handleSubmit}
          style={{
            width: "100%",
            padding: "8px 16px",
            backgroundColor: "#dc2626",
            color: "#fff",
            borderRadius: "4px",
            border: "none",
            fontSize: "14px",
            fontWeight: "500",
            cursor: "pointer",
            transition: "background-color 0.2s",
          }}
          onMouseOver={(e) => (e.currentTarget.style.backgroundColor = "#b91c1c")}
          onMouseOut={(e) => (e.currentTarget.style.backgroundColor = "#dc2626")}
        >
          {t("Report Outbreak", "وباء کی رپورٹ کریں")}
        </button>
      </div>

      <div style={{ backgroundColor: "#1e293b", borderRadius: "8px", boxShadow: "0 4px 6px -1px rgb(0 0 0 / 0.3)", padding: "24px", marginBottom: "24px" }}>
        <h2 style={{ fontSize: "18px", fontWeight: "600", marginBottom: "16px", color: "#f1f5f9" }}>
          {t("Reported Outbreaks", "رپورٹ شدہ وباؤں")} ({outbreaks.length})
        </h2>

        <ul style={{ display: "flex", flexDirection: "column", gap: "16px", listStyle: "none", padding: 0, margin: 0 }}>
          {outbreaks.length === 0 ? (
            <li style={{ color: "#94a3b8", padding: "16px", backgroundColor: "#0f172a", borderRadius: "8px", textAlign: "center" }}>
              {t("No outbreaks match these filters.", "ان فلٹرز پر کوئی وباء نہیں ملی۔")}
            </li>
          ) : (
            outbreaks.map((outbreak) => {
              const s = statusColors[outbreak.status ?? "active"] ?? statusColors.active;
              return (
                <li
                  key={outbreak.id}
                  style={{
                    padding: "16px",
                    borderRadius: "8px",
                    backgroundColor: "#1a1212",
                    border: `1px solid ${outbreak.status === "active" ? "#991b1b" : "#334155"}`,
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <span style={{ fontSize: "20px" }}>⚠️</span>
                      <span style={{ fontSize: "16px", fontWeight: "600", color: "#fca5a5" }}>
                        {outbreak.disease || t("Unknown Disease", "نامعلوم بیماری")}
                      </span>
                      <span style={{ fontSize: "11px", fontWeight: "600", padding: "2px 8px", borderRadius: "10px", backgroundColor: s.bg, color: s.fg }}>
                        {t(s.en, s.ur)}
                      </span>
                      {outbreak.reportedDate && (
                        <span style={{ fontSize: "12px", color: "#94a3b8" }}>{formatDate(outbreak.reportedDate)}</span>
                      )}
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 16px", fontSize: "14px" }}>
                      <span style={{ color: "#f87171", fontWeight: "500" }}>
                        {t("Locality:", "مقام:")}
                      </span>
                      <span style={{ color: "#fca5a5" }}>
                        {outbreak.province || t("Unknown", "نامعلوم")}
                      </span>

                      {outbreak.geoCoordinates && (
                        <>
                          <span style={{ color: "#f87171", fontWeight: "500" }}>
                            {t("Coordinates:", "کوآرڈینیٹس:")}
                          </span>
                          <span style={{ color: "#fca5a5", fontFamily: "monospace", fontSize: "12px" }}>
                            {outbreak.geoCoordinates}
                          </span>
                        </>
                      )}

                      {outbreak.advisory && (
                        <>
                          <span style={{ color: "#f87171", fontWeight: "500" }}>
                            {t("Advisory:", "مشورہ:")}
                          </span>
                          <span style={{ color: "#fca5a5" }}>{outbreak.advisory}</span>
                        </>
                      )}
                    </div>

                    {/* Share / manage */}
                    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "4px" }}>
                      <button onClick={() => shareAdvisory(outbreak.id!, "copy")} style={btn("#0891b2")}>
                        {copiedId === outbreak.id ? `✓ ${t("Copied!", "کاپی ہو گیا!")}` : `📋 ${t("Copy advisory", "مشورہ کاپی کریں")}`}
                      </button>
                      <button onClick={() => shareAdvisory(outbreak.id!, "whatsapp")} style={btn("#25D366")}>
                        💬 {t("Share advisory", "مشورہ شیئر کریں")}
                      </button>
                      {outbreak.status === "active" && (
                        <>
                          <button onClick={() => markStatus(outbreak.id!, "contained")} style={btn("#d97706")}>
                            {t("Mark contained", "قابو میں")}
                          </button>
                          <button onClick={() => markStatus(outbreak.id!, "resolved")} style={btn("#16a34a")}>
                            {t("Mark resolved", "ختم")}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })
          )}
        </ul>
      </div>

      <div
        style={{
          padding: "16px",
          backgroundColor: "#0c2540",
          border: "1px solid #0c4a6e",
          borderRadius: "8px",
          borderLeft: "4px solid #2563eb",
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
          <span style={{ fontSize: "20px" }}>ℹ️</span>
          <div>
            <h3 style={{ fontSize: "14px", fontWeight: "600", color: "#38bdf8", marginBottom: "4px" }}>
              {t("Biosafety Advisories", "بایو سیفٹی مشورے")}
            </h3>
            <p style={{ fontSize: "14px", color: "#38bdf8", margin: 0 }}>
              {t(
                "Punjab - Quarantine required for Hemorrhagic Septicemia (HS) cases. Contact local livestock department for guidance.",
                "پنجاب - ہیمرجک سیپٹیسیمیا (HS) کیسز کے لیے قرنطینہ ضروری ہے۔ رہنمائی کے لیے مقامی لائیو سٹاک ڈیپارٹمنٹ سے رابطہ کریں۔",
              )}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Outbreaks;
