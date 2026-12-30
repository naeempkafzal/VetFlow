import { useState, useEffect } from "react";
import type { AppointmentPrefill, PageFilter } from "../App";

interface Appointment {
  id?: number;
  animalId?: number | null;
  ownerName?: string;
  reason?: string;
  appointmentDate?: string;
  status?: string;
  visitMode?: string;
  durationMinutes?: number;
}

interface Conflict {
  id: number;
  ownerName: string;
  reason: string;
  appointmentDate: string;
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

const statusColors: Record<string, { bg: string; fg: string }> = {
  scheduled: { bg: "#1d2b45", fg: "#93c5fd" },
  completed: { bg: "#0d3a1c", fg: "#4ade80" },
  cancelled: { bg: "#3f1d1d", fg: "#f87171" },
};

const Appointments = ({
  language,
  filter,
  onNavigate,
  prefill,
  onPrefillConsumed,
}: {
  language: string;
  filter: PageFilter;
  onNavigate: (page: string, filter?: PageFilter) => void;
  prefill: AppointmentPrefill | null;
  onPrefillConsumed: () => void;
}) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict[] | null>(null);
  const [pendingBody, setPendingBody] = useState<any>(null);
  const [newAppointment, setNewAppointment] = useState({
    ownerName: "",
    reason: "",
    appointmentDate: "",
    animalId: "",
    visitMode: "CLINIC",
    durationMinutes: "30",
  });

  const todayOnly = filter.scope === "today";
  const today = new Date().toISOString().split("T")[0];

  useEffect(() => {
    Promise.all([
      fetch("/api/appointments").then((r) => r.json()),
      fetch("/api/records").then((r) => r.json()),
    ])
      .then(([apts, animals]) => {
        setAppointments(apts);
        setAnimals(animals);
      })
      .catch((error) => console.error("Error fetching appointments:", error));
  }, []);

  // Consume a follow-up prefill coming from the Records page
  useEffect(() => {
    if (!prefill) return;
    setNewAppointment((cur) => ({
      ...cur,
      animalId: prefill.animalId ? String(prefill.animalId) : "",
      ownerName: prefill.ownerName ?? cur.ownerName,
      reason: prefill.reason ?? cur.reason,
    }));
    onPrefillConsumed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  const book = async (force = false) => {
    setError(null);
    setConflict(null);
    if (!newAppointment.appointmentDate) {
      setError(t("Please select a date and time", "براہِ کرم تاریخ اور وقت منتخب کریں"));
      return;
    }
    const body = {
      ownerName: newAppointment.ownerName,
      reason: newAppointment.reason,
      appointmentDate: newAppointment.appointmentDate,
      animalId: newAppointment.animalId || undefined,
      visitMode: newAppointment.visitMode,
      durationMinutes: newAppointment.durationMinutes,
      force,
    };
    if (force) setPendingBody(null);

    try {
      const response = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();

      if (response.status === 409) {
        // Slot overlap: warn and offer "book anyway"
        setConflict(data.conflicts ?? []);
        setPendingBody(body);
        return;
      }
      if (!response.ok) {
        setError(data.error || "Failed to book");
        return;
      }

      setAppointments((cur) => [data, ...cur]);
      setNewAppointment({ ownerName: "", reason: "", appointmentDate: "", animalId: "", visitMode: "CLINIC", durationMinutes: "30" });
    } catch (err) {
      console.error("Error adding appointment:", err);
      setError(String(err));
    }
  };

  const markStatus = async (id: number, status: string) => {
    await fetch(`/api/appointments/${id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setAppointments((cur) => cur.map((a) => (a.id === id ? { ...a, status } : a)));
  };

  const shown = todayOnly
    ? appointments.filter((a) => a.appointmentDate?.startsWith(today))
    : appointments;

  return (
    <div style={{ padding: "32px 16px", maxWidth: "1280px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", marginBottom: "16px", color: "#f1f5f9" }}>
        {t("Appointments", "ملاقاتیں")}
      </h1>

      {todayOnly && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", padding: "12px 16px", backgroundColor: "#0c2540", border: "1px solid #0c4a6e", borderRadius: "8px", marginBottom: "16px" }}>
          <span style={{ color: "#38bdf8", fontSize: "14px" }}>
            📅 {t("Showing today's appointments only", "صرف آج کی ملاقاتیں دکھائی جا رہی ہیں")}
          </span>
          <button onClick={() => onNavigate("/appointments")} style={btn("#334155")}>
            ✕ {t("Show all", "سب دکھائیں")}
          </button>
        </div>
      )}

      <div style={{ marginBottom: "24px", padding: "24px", backgroundColor: "#1e293b", borderRadius: "8px" }}>
        <h2 style={{ fontSize: "18px", fontWeight: "600", marginBottom: "16px", color: "#f1f5f9" }}>
          {t("Schedule New Appointment", "نئی ملاقات مقرر کریں")}
        </h2>

        {error && (
          <div style={{ padding: "12px 16px", backgroundColor: "#7f1d1d", borderRadius: "8px", color: "#fecaca", marginBottom: "16px" }}>
            ❌ {error}
          </div>
        )}

        {conflict && (
          <div style={{ padding: "12px 16px", backgroundColor: "#431407", border: "1px solid #9a3412", borderRadius: "8px", marginBottom: "16px" }}>
            <div style={{ color: "#fdba74", fontSize: "14px", fontWeight: "600" }}>
              ⚠️ {t("This slot overlaps another appointment:", "یہ وقت دوسری ملاقات سے ٹکرا رہا ہے:")}
            </div>
            {conflict.map((c) => (
              <div key={c.id} style={{ color: "#fed7aa", fontSize: "13px", marginTop: "4px" }}>
                • {new Date(c.appointmentDate).toLocaleString("en-GB")} — {c.ownerName} ({c.reason})
              </div>
            ))}
            <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
              <button onClick={() => book(true)} style={btn("#d97706")}>
                {t("Book anyway", "پھر بھی بک کریں")}
              </button>
              <button onClick={() => setConflict(null)} style={btn("#334155")}>
                {t("Change time", "وقت بدلیں")}
              </button>
            </div>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "12px", marginBottom: "16px" }}>
          <div>
            <label style={labelStyle}>{t("Animal (optional):", "جانور (اختیاری):")}</label>
            <select
              value={newAppointment.animalId}
              onChange={(e) => {
                const id = e.target.value;
                const animal = animals.find((a) => String(a.id) === id);
                setNewAppointment({
                  ...newAppointment,
                  animalId: id,
                  ownerName: animal?.ownerName ?? newAppointment.ownerName,
                });
              }}
              style={inputStyle}
            >
              <option value="">{t("— none —", "— کوئی نہیں —")}</option>
              {animals.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.id} — {a.name} ({a.species})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={labelStyle}>{t("Owner Name:", "مالک کا نام:")}</label>
            <input type="text" value={newAppointment.ownerName} onChange={(e) => setNewAppointment({ ...newAppointment, ownerName: e.target.value })} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>{t("Reason:", "وجہ:")}</label>
            <input type="text" value={newAppointment.reason} onChange={(e) => setNewAppointment({ ...newAppointment, reason: e.target.value })} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>{t("Date & Time:", "تاریخ اور وقت:")}</label>
            <input type="datetime-local" value={newAppointment.appointmentDate} onChange={(e) => setNewAppointment({ ...newAppointment, appointmentDate: e.target.value })} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>{t("Duration:", "دورانیہ:")}</label>
            <select value={newAppointment.durationMinutes} onChange={(e) => setNewAppointment({ ...newAppointment, durationMinutes: e.target.value })} style={inputStyle}>
              <option value="15">15 min</option>
              <option value="30">30 min</option>
              <option value="45">45 min</option>
              <option value="60">60 min</option>
            </select>
          </div>
          <div>
            <label style={labelStyle}>{t("Visit mode:", "وزٹ کی قسم:")}</label>
            <select value={newAppointment.visitMode} onChange={(e) => setNewAppointment({ ...newAppointment, visitMode: e.target.value })} style={inputStyle}>
              <option value="CLINIC">🏥 {t("At the clinic", "کلینک میں")}</option>
              <option value="HOME_VISIT">🏠 {t("Home / farm visit", "گھر / فارم وزٹ")}</option>
            </select>
          </div>
        </div>

        <button onClick={() => book(false)} style={{ ...btn("#2563eb"), padding: "10px 20px", fontSize: "14px" }}>
          {t("Add Appointment", "ملاقات شامل کریں")}
        </button>
      </div>

      <div style={{ backgroundColor: "#1e293b", borderRadius: "8px", overflow: "hidden" }}>
        <h2 style={{ fontSize: "18px", fontWeight: "600", padding: "16px", color: "#f1f5f9", borderBottom: "1px solid #334155" }}>
          {t("Scheduled Appointments", "مقررہ ملاقاتیں")} ({shown.length})
        </h2>

        {shown.length === 0 ? (
          <div style={{ padding: "32px", textAlign: "center", color: "#94a3b8" }}>
            {t("No appointments to show", "کوئی ملاقات نہیں")}
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ backgroundColor: "#0f172a" }}>
                  {[
                    t("Date", "تاریخ"), t("Owner/Staff", "مالک"), t("Reason", "وجہ"),
                    t("Mode", "قسم"), t("Status", "حالت"), "",
                  ].map((h, i) => (
                    <th key={i} style={{ border: "1px solid #334155", padding: "12px", textAlign: "left", fontSize: "14px", fontWeight: "600", color: "#f1f5f9" }}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((apt, i) => {
                  const isToday = apt.appointmentDate?.startsWith(today);
                  const color = statusColors[apt.status ?? "scheduled"] ?? statusColors.scheduled;
                  return (
                    <tr key={apt.id ?? i} style={{ backgroundColor: isToday ? "#14304d" : i % 2 === 0 ? "#1e293b" : "#0f172a" }}>
                      <td style={{ border: "1px solid #334155", padding: "12px", fontSize: "14px", color: "#f1f5f9" }}>
                        {apt.appointmentDate?.replace("T", " ")}
                        {isToday && <span style={{ marginLeft: "6px", fontSize: "11px", color: "#38bdf8" }}>● {t("today", "آج")}</span>}
                      </td>
                      <td style={{ border: "1px solid #334155", padding: "12px", fontSize: "14px", color: "#f1f5f9", fontWeight: "500" }}>
                        {apt.ownerName}
                      </td>
                      <td style={{ border: "1px solid #334155", padding: "12px", fontSize: "14px", color: "#cbd5e1" }}>
                        {apt.reason || t("N/A", "—")}
                      </td>
                      <td style={{ border: "1px solid #334155", padding: "12px", fontSize: "14px" }}>
                        {apt.visitMode === "HOME_VISIT" ? "🏠 " + t("Home visit", "فارم وزٹ") : "🏥 " + t("Clinic", "کلینک")}
                      </td>
                      <td style={{ border: "1px solid #334155", padding: "12px" }}>
                        <span style={{ fontSize: "11px", fontWeight: "600", padding: "2px 8px", borderRadius: "10px", backgroundColor: color.bg, color: color.fg }}>
                          {apt.status || "scheduled"}
                        </span>
                      </td>
                      <td style={{ border: "1px solid #334155", padding: "8px" }}>
                        {apt.status === "scheduled" && (
                          <>
                            <button onClick={() => markStatus(apt.id!, "completed")} style={{ ...btn("#16a34a"), padding: "4px 10px", fontSize: "11px", marginRight: "4px" }}>
                              ✓ {t("Done", "مکمل")}
                            </button>
                            <button onClick={() => markStatus(apt.id!, "cancelled")} style={{ ...btn("#7f1d1d"), padding: "4px 10px", fontSize: "11px" }}>
                              ✕
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default Appointments;
