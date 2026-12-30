import { useState, useEffect } from "react";
import type { PageFilter } from "../App";
import { formatDate, whatsappShareLink } from "@/lib/whatsapp";
import { clinicName } from "@shared/templates";

interface Vaccination {
  id?: number;
  animalId?: number;
  vaccineName?: string;
  dateAdministered?: string;
  nextDueDate?: string;
  administeredBy?: string | null;
}

interface Protocol {
  id?: number;
  name?: string;
  species?: string | null;
  doseIntervalDays?: number;
  totalDoses?: number;
  boosterIntervalDays?: number;
  notes?: string | null;
}

interface Animal {
  id?: number;
  name?: string;
  species?: string;
  ownerName?: string;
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

/** Status of a single vaccination row relative to today. */
const dueStatus = (nextDueDate?: string): "overdue" | "soon" | "ok" | "none" => {
  if (!nextDueDate) return "none";
  const due = new Date(nextDueDate).getTime();
  const now = Date.now();
  if (due < now) return "overdue";
  const sevenDays = now + 7 * 24 * 60 * 60 * 1000;
  if (due <= sevenDays) return "soon";
  return "ok";
};

const Vaccinations = ({
  language,
  filter,
  onNavigate,
}: {
  language: string;
  filter: PageFilter;
  onNavigate: (page: string, filter?: PageFilter) => void;
}) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [vaccinations, setVaccinations] = useState<Vaccination[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [certificateAnimalId, setCertificateAnimalId] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const [form, setForm] = useState({
    animalId: "",
    protocolId: "",
    vaccineName: "",
    doseNumber: "1",
    dateAdministered: new Date().toISOString().split("T")[0],
    nextDueDate: "",
    administeredBy: "",
  });

  const overdueOnly = filter.scope === "overdue";
  const selectedProtocol = protocols.find((p) => String(p.id) === form.protocolId);

  useEffect(() => {
    Promise.all([
      fetch("/api/vaccinations").then((r) => r.json()),
      fetch("/api/records").then((r) => r.json()),
      fetch("/api/vaccinations/protocols").then((r) => r.json()),
    ])
      .then(([vax, animals, protocols]) => {
        setVaccinations(vax);
        setAnimals(animals);
        setProtocols(protocols);
      })
      .catch((err) => console.error("Fetch error:", err));
  }, []);

  const animalName = (id?: number) => {
    const a = animals.find((x) => x.id === id);
    return a ? `${a.name} (${a.species})` : `#${id}`;
  };

  const submit = async () => {
    setError(null);
    setNotice(null);
    if (!form.animalId || !form.vaccineName) {
      setError(t("Select an animal and a vaccine (or protocol).", "جانور اور ویکسین (یا پروٹوکول) منتخب کریں۔"));
      return;
    }
    const body: Record<string, unknown> = {
      animalId: form.animalId,
      vaccineName: form.vaccineName,
      dateAdministered: form.dateAdministered,
      administeredBy: form.administeredBy || undefined,
    };
    if (form.protocolId) {
      body.protocolId = form.protocolId;
      body.doseNumber = form.doseNumber;
      // Next due date is computed from the protocol when left blank
      if (form.nextDueDate) body.nextDueDate = form.nextDueDate;
    } else if (form.nextDueDate) {
      body.nextDueDate = form.nextDueDate;
    }

    try {
      const res = await fetch("/api/vaccinations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save");
        return;
      }
      setVaccinations((cur) => [data, ...cur]);
      if (data.nextDueDate) {
        setNotice(`✅ ${t("Saved. Next dose due:", "محفوظ ہو گیا۔ اگلی خوراک:")} ${formatDate(data.nextDueDate)}`);
      } else {
        setNotice(`✅ ${t("Vaccination recorded.", "ویکسین ریکارڈ ہو گئی۔")}`);
      }
      setForm({ ...form, vaccineName: "", nextDueDate: "" });
    } catch (err) {
      console.error("Error adding vaccination:", err);
      setError(String(err));
    }
  };

  // --- Certificate / shareable vaccination summary per animal ---
  const certificateAnimal = animals.find((a) => String(a.id) === certificateAnimalId);
  const certificateRows = certificateAnimalId
    ? vaccinations.filter((v) => String(v.animalId) === certificateAnimalId)
    : [];

  const certificateText = () => {
    const lines = [
      `💉 ${clinicName()} — ${t("Vaccination Record", "ویکسین ریکارڈ")}`,
      "",
      `🐾 ${certificateAnimal?.name ?? ""} (${certificateAnimal?.species ?? ""})`,
      `👤 ${certificateAnimal?.ownerName ?? ""}`,
      "",
    ];
    if (certificateRows.length === 0) {
      lines.push(t("No vaccinations recorded.", "کوئی ویکسین ریکارڈ نہیں۔"));
    } else {
      certificateRows.forEach((v) => {
        lines.push(
          `• ${v.vaccineName} — ${t("given", "دی گئی")} ${formatDate(v.dateAdministered)}` +
            (v.nextDueDate ? ` — ${t("next due", "اگلی")} ${formatDate(v.nextDueDate)}` : ""),
        );
      });
    }
    lines.push("", `— ${clinicName()} · ${formatDate(new Date())}`);
    return lines.join("\n");
  };

  const copyCertificate = async () => {
    const text = certificateText();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.open(whatsappShareLink(text), "_blank");
    }
  };

  // --- List filtering ---
  const decorated = vaccinations.map((v) => ({ v, status: dueStatus(v.nextDueDate) }));
  const shown = overdueOnly ? decorated.filter((d) => d.status === "overdue") : decorated;

  return (
    <div style={{ padding: "32px 16px", maxWidth: "1280px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", marginBottom: "8px", color: "#f1f5f9" }}>
        {t("Vaccination Management", "ویکسین کا نظام")}
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "32px" }}>
        {t(
          "Record shots against reusable protocols — due dates are computed automatically.",
          "دوبارہ استعمال ہونے والے پروٹوکول کے مطابق ویکسین ریکارڈ کریں — اگلی تاریخ خود بخود طے ہو جاتی ہے۔",
        )}
      </p>

      {overdueOnly && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "12px 16px", backgroundColor: "#3f1d1d", border: "1px solid #7f1d1d", borderRadius: "8px", marginBottom: "16px" }}>
          <span style={{ color: "#fca5a5", fontSize: "14px" }}>
            ⚠️ {t("Showing overdue vaccinations only", "صرف وقت سے گزر چکی ویکسین")}
          </span>
          <button onClick={() => onNavigate("/vaccinations")} style={btn("#334155")}>
            ✕ {t("Show all", "سب دکھائیں")}
          </button>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "24px", marginBottom: "24px" }}>
        {/* Record a shot */}
        <div style={{ padding: "24px", backgroundColor: "#1e293b", borderRadius: "8px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: "600", marginBottom: "16px", color: "#f1f5f9" }}>
            {t("Record a Vaccination", "ویکسین درج کریں")}
          </h2>

          {error && (
            <div style={{ padding: "10px 14px", backgroundColor: "#7f1d1d", borderRadius: "8px", color: "#fecaca", marginBottom: "12px", fontSize: "13px" }}>
              ❌ {error}
            </div>
          )}
          {notice && (
            <div style={{ padding: "10px 14px", backgroundColor: "#0d3a1c", borderRadius: "8px", color: "#bbf7d0", marginBottom: "12px", fontSize: "13px" }}>
              {notice}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div>
              <label style={labelStyle}>{t("Animal:", "جانور:")}</label>
              <select value={form.animalId} onChange={(e) => setForm({ ...form, animalId: e.target.value })} style={inputStyle}>
                <option value="">{t("— select animal —", "— جانور منتخب کریں —")}</option>
                {animals.map((a) => (
                  <option key={a.id} value={a.id}>
                    #{a.id} — {a.name} ({a.species})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={labelStyle}>{t("Protocol (optional — auto due dates):", "پروٹوکول (اختیاری — خودکار تاریخ):")}</label>
              <select
                value={form.protocolId}
                onChange={(e) => {
                  const id = e.target.value;
                  const p = protocols.find((x) => String(x.id) === id);
                  setForm({
                    ...form,
                    protocolId: id,
                    vaccineName: p ? p.name ?? "" : "",
                    nextDueDate: "", // let the server compute it
                  });
                }}
                style={inputStyle}
              >
                <option value="">{t("— manual entry —", "— دستاندخال —")}</option>
                {protocols.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.totalDoses}× / {p.doseIntervalDays}d{p.boosterIntervalDays ? ` → booster ${p.boosterIntervalDays}d` : ""})
                  </option>
                ))}
              </select>
              {selectedProtocol?.notes && (
                <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>{selectedProtocol.notes}</div>
              )}
            </div>

            <div>
              <label style={labelStyle}>{t("Vaccine name:", "ویکسین کا نام:")}</label>
              <input type="text" value={form.vaccineName} onChange={(e) => setForm({ ...form, vaccineName: e.target.value })} style={inputStyle} />
            </div>

            {form.protocolId && (
              <div>
                <label style={labelStyle}>{t("Dose number in series:", "سیریز میں خوراک نمبر:")}</label>
                <input type="number" min={1} value={form.doseNumber} onChange={(e) => setForm({ ...form, doseNumber: e.target.value })} style={inputStyle} />
                {selectedProtocol && (
                  <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
                    {Number(form.doseNumber) < (selectedProtocol.totalDoses ?? 1)
                      ? `→ ${t("next dose in", "اگلی خوراک")} ${selectedProtocol.doseIntervalDays} ${t("days", "دن")}`
                      : `→ ${t("booster in", "بوسٹر")} ${selectedProtocol.boosterIntervalDays} ${t("days", "دن")}`}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
              <div>
                <label style={labelStyle}>{t("Date given:", "تاریخ:")}</label>
                <input type="date" value={form.dateAdministered} onChange={(e) => setForm({ ...form, dateAdministered: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>
                  {t("Next due:", "اگلی تاریخ:")}
                  {form.protocolId && <span style={{ color: "#38bdf8", fontSize: "12px" }}> ({t("auto", "خودکار")})</span>}
                </label>
                <input
                  type="date"
                  value={form.nextDueDate}
                  onChange={(e) => setForm({ ...form, nextDueDate: e.target.value })}
                  placeholder={form.protocolId ? "auto" : ""}
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label style={labelStyle}>{t("Administered by:", "کس نے دی:")}</label>
              <input type="text" value={form.administeredBy} onChange={(e) => setForm({ ...form, administeredBy: e.target.value })} style={inputStyle} />
            </div>

            <button onClick={submit} style={{ ...btn("#2563eb"), padding: "10px 20px", fontSize: "14px" }}>
              {t("Add Vaccination", "ویکسین شامل کریں")}
            </button>
          </div>
        </div>

        {/* Vaccination certificate / summary */}
        <div style={{ padding: "24px", backgroundColor: "#1e293b", borderRadius: "8px" }}>
          <h2 style={{ fontSize: "18px", fontWeight: "600", marginBottom: "16px", color: "#f1f5f9" }}>
            {t("Vaccination Certificate / Summary", "ویکسین سرٹیفکیٹ / خلاصہ")}
          </h2>
          <p style={{ fontSize: "13px", color: "#94a3b8", margin: "0 0 12px 0" }}>
            {t(
              "Pick an animal to build a shareable vaccination record for the owner.",
              "مالک کے لیے شیئر کیا جانے والا ویکسین ریکارڈ بنانے کے لیے جانور منتخب کریں۔",
            )}
          </p>

          <select value={certificateAnimalId} onChange={(e) => setCertificateAnimalId(e.target.value)} style={inputStyle}>
            <option value="">{t("— select animal —", "— جانور منتخب کریں —")}</option>
            {animals.map((a) => (
              <option key={a.id} value={a.id}>
                #{a.id} — {a.name} ({a.species})
              </option>
            ))}
          </select>

          {certificateAnimal && (
            <div style={{ marginTop: "16px", padding: "16px", border: "1px dashed #475569", borderRadius: "8px", backgroundColor: "#0f172a" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                <div>
                  <div style={{ fontSize: "16px", fontWeight: "600", color: "#f1f5f9" }}>
                    💉 {certificateAnimal.name} <span style={{ color: "#94a3b8", fontSize: "13px" }}>· {certificateAnimal.species}</span>
                  </div>
                  <div style={{ fontSize: "13px", color: "#cbd5e1" }}>👤 {certificateAnimal.ownerName}</div>
                </div>
                <span style={{ fontSize: "11px", padding: "2px 8px", borderRadius: "10px", backgroundColor: "#1d2b45", color: "#93c5fd" }}>
                  {certificateRows.length} {t("shots", "خوراکیں")}
                </span>
              </div>

              <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "6px" }}>
                {certificateRows.length === 0 ? (
                  <div style={{ fontSize: "13px", color: "#94a3b8" }}>{t("No vaccinations recorded yet.", "ابھی کوئی ویکسین ریکارڈ نہیں۔")}</div>
                ) : (
                  certificateRows.map((v) => (
                    <div key={v.id} style={{ display: "flex", justifyContent: "space-between", gap: "8px", fontSize: "13px", padding: "6px 8px", backgroundColor: "#1e293b", borderRadius: "6px" }}>
                      <span style={{ color: "#f1f5f9" }}>{v.vaccineName}</span>
                      <span style={{ color: "#94a3b8", textAlign: "right" }}>
                        {formatDate(v.dateAdministered)}
                        {v.nextDueDate && ` → ${formatDate(v.nextDueDate)}`}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div style={{ display: "flex", gap: "8px", marginTop: "16px", flexWrap: "wrap" }}>
                <button onClick={copyCertificate} style={btn("#16a34a")}>
                  {copied ? `✓ ${t("Copied!", "کاپی ہو گیا!")}` : `📋 ${t("Copy text", "متن کاپی کریں")}`}
                </button>
                <a href={whatsappShareLink(certificateText())} target="_blank" rel="noreferrer" style={{ ...btn("#25D366"), textDecoration: "none", display: "inline-block" }}>
                  💬 {t("Share on WhatsApp", "واٹس ایپ پر شیئر کریں")}
                </a>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Vaccination log */}
      <div style={{ backgroundColor: "#1e293b", borderRadius: "8px", overflow: "hidden" }}>
        <h2 style={{ fontSize: "18px", fontWeight: "600", padding: "16px", color: "#f1f5f9", borderBottom: "1px solid #334155" }}>
          {t("Vaccination Log", "ویکسین ریکارڈ")} ({shown.length})
        </h2>
        {shown.length === 0 ? (
          <div style={{ padding: "32px", textAlign: "center", color: "#94a3b8" }}>
            {t("No vaccinations to show", "کوئی ویکسین نہیں")}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", padding: "16px" }}>
            {shown.map(({ v, status }) => (
              <div
                key={v.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  padding: "12px 16px",
                  border: `1px solid ${status === "overdue" ? "#7f1d1d" : "#334155"}`,
                  borderLeft: `4px solid ${status === "overdue" ? "#dc2626" : status === "soon" ? "#d97706" : "#16a34a"}`,
                  borderRadius: "8px",
                  backgroundColor: status === "overdue" ? "#2a1212" : "#0f172a",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div style={{ fontSize: "14px", fontWeight: "600", color: "#f1f5f9" }}>
                    {animalName(v.animalId)} — {v.vaccineName}
                  </div>
                  <div style={{ fontSize: "13px", color: "#cbd5e1", marginTop: "2px" }}>
                    {t("Given", "دی گئی")} {formatDate(v.dateAdministered)}
                    {v.administeredBy && ` · ${v.administeredBy}`}
                  </div>
                </div>
                {v.nextDueDate && (
                  <span
                    style={{
                      fontSize: "12px",
                      fontWeight: "600",
                      padding: "4px 10px",
                      borderRadius: "10px",
                      backgroundColor: status === "overdue" ? "#7f1d1d" : status === "soon" ? "#431407" : "#0d3a1c",
                      color: status === "overdue" ? "#fecaca" : status === "soon" ? "#fdba74" : "#4ade80",
                    }}
                  >
                    {status === "overdue"
                      ? `⚠️ ${t("OVERDUE since", "معیورہ")}`
                      : status === "soon"
                        ? t("Due soon:", "جلد:")
                        : t("Next:", "اگلی:")}{" "}
                    {formatDate(v.nextDueDate)}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Vaccinations;
