import { useState, useEffect, FormEvent } from "react";

interface Animal {
  id?: number;
  name?: string;
  ownerName?: string;
  ownerContact?: string;
  species?: string;
  breed?: string;
  location?: string;
  age?: number;
}

interface Visit {
  id?: number;
  animalId?: number;
  visitDate?: string;
  symptoms?: string;
  diagnosis?: string;
  treatment?: string;
  medications?: string;
  notes?: string;
  veterinarianName?: string;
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

const cardStyle: React.CSSProperties = {
  padding: "24px",
  backgroundColor: "#1e293b",
  borderRadius: "8px",
  maxWidth: "500px",
  marginBottom: "32px",
};

const Records = ({ language = "en" }: { language?: string }) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [error, setError] = useState<string | null>(null);

  const emptyAnimalForm = { name: "", ownerName: "", ownerContact: "", species: "", breed: "", location: "" };
  const [form, setForm] = useState(emptyAnimalForm);

  const emptyVisitForm = { animalId: "", symptoms: "", diagnosis: "", treatment: "", medications: "", notes: "", veterinarianName: "" };
  const [visitForm, setVisitForm] = useState(emptyVisitForm);

  const loadAll = async () => {
    try {
      const [animalsRes, visitsRes] = await Promise.all([
        fetch("/api/records"),
        fetch("/api/visit-records"),
      ]);
      if (animalsRes.ok) setAnimals(await animalsRes.json());
      if (visitsRes.ok) setVisits(await visitsRes.json());
    } catch (err) {
      console.error("Fetch error:", err);
      setError(t("Failed to load records", "ریکارڈز لوڈ نہیں ہو سکے"));
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAnimalSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    fetch("/api/records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    })
      .then((res) => {
        if (!res.ok) return res.json().then((b) => { throw new Error(b.error || "Failed to add animal"); });
        setForm(emptyAnimalForm);
        return loadAll();
      })
      .catch((err) => setError(err.message));
  };

  const handleVisitSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    fetch("/api/visit-records", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...visitForm, animalId: parseInt(visitForm.animalId) }),
    })
      .then((res) => {
        if (!res.ok) return res.json().then((b) => { throw new Error(b.error || "Failed to add visit"); });
        setVisitForm(emptyVisitForm);
        return loadAll();
      })
      .catch((err) => setError(err.message));
  };

  const animalName = (id?: number) =>
    animals.find((a) => a.id === id)?.name || `#${id ?? "?"}`;

  return (
    <div style={{ padding: "32px 16px", maxWidth: "1280px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", color: "#f1f5f9", marginBottom: "8px" }}>
        {t("Animal Records", "جانور کے ریکارڈز")}
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "32px" }}>
        {t("Register animals and keep complete medical visit histories", "جانور رجسٹر کریں اور مکمل طبی وزٹ ہسٹری رکھیں")}
      </p>

      {error && (
        <div style={{ ...cardStyle, backgroundColor: "#7f1d1d", maxWidth: "none" }}>
          ❌ {error}
        </div>
      )}

      <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
        {t("Register New Animal", "نیا جانور رجسٹر کریں")}
      </h2>
      <form onSubmit={handleAnimalSubmit} style={cardStyle}>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Name:", "نام:")}</label>
          <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required style={inputStyle} />
        </div>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Owner Name:", "مالک کا نام:")}</label>
          <input type="text" value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} required style={inputStyle} />
        </div>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Owner Contact:", "مالک کا رابطہ:")}</label>
          <input type="text" value={form.ownerContact} onChange={(e) => setForm({ ...form, ownerContact: e.target.value })} placeholder="+92 300 0000000" style={inputStyle} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
          <div>
            <label style={labelStyle}>{t("Species:", "نوع:")}</label>
            <input type="text" value={form.species} onChange={(e) => setForm({ ...form, species: e.target.value })} required placeholder="cow / buffalo / goat / dog / cat" style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>{t("Breed:", "نسل:")}</label>
            <input type="text" value={form.breed} onChange={(e) => setForm({ ...form, breed: e.target.value })} style={inputStyle} />
          </div>
        </div>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Location:", "مقام:")}</label>
          <input type="text" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Punjab" style={inputStyle} />
        </div>
        <button type="submit" style={{ width: "100%", padding: "10px 16px", backgroundColor: "#2563eb", color: "#fff", borderRadius: "6px", border: "none", fontSize: "14px", fontWeight: "500", cursor: "pointer" }}>
          {t("Add Animal", "جانور شامل کریں")}
        </button>
      </form>

      <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", margin: "32px 0 16px" }}>
        {t("Registered Animals", "رجسٹرڈ جانور")} ({animals.length})
      </h2>
      <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "16px", listStyle: "none", padding: 0 }}>
        {animals.length === 0 ? (
          <li style={{ color: "#94a3b8", padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px" }}>
            {t("No records found.", "کوئی ریکارڈ نہیں ملا.")}
          </li>
        ) : (
          animals.map((animal) => (
            <li key={animal.id} style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155" }}>
              <div style={{ fontSize: "16px", fontWeight: "600", color: "#f1f5f9", marginBottom: "4px" }}>
                #{animal.id} · {animal.name}
              </div>
              <div style={{ fontSize: "13px", color: "#cbd5e1" }}>
                {animal.species}
                {animal.breed ? ` (${animal.breed})` : ""}
              </div>
              <div style={{ fontSize: "13px", color: "#94a3b8", marginTop: "8px" }}>
                👤 {animal.ownerName}
                {animal.location ? ` · 📍 ${animal.location}` : ""}
              </div>
            </li>
          ))
        )}
      </ul>

      <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", margin: "32px 0 16px" }}>
        {t("Record Medical Visit", "طبی وزٹ درج کریں")}
      </h2>
      <form onSubmit={handleVisitSubmit} style={cardStyle}>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Animal:", "جانور:")}</label>
          <select
            value={visitForm.animalId}
            onChange={(e) => setVisitForm({ ...visitForm, animalId: e.target.value })}
            required
            style={inputStyle}
          >
            <option value="">{t("Select an animal…", "جانور منتخب کریں…")}</option>
            {animals.map((a) => (
              <option key={a.id} value={a.id}>
                #{a.id} — {a.name} ({a.species})
              </option>
            ))}
          </select>
        </div>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Symptoms:", "علامات:")}</label>
          <input type="text" value={visitForm.symptoms} onChange={(e) => setVisitForm({ ...visitForm, symptoms: e.target.value })} style={inputStyle} />
        </div>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Diagnosis:", "تشخیص:")}</label>
          <input type="text" value={visitForm.diagnosis} onChange={(e) => setVisitForm({ ...visitForm, diagnosis: e.target.value })} required style={inputStyle} />
        </div>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Treatment:", "علاج:")}</label>
          <input type="text" value={visitForm.treatment} onChange={(e) => setVisitForm({ ...visitForm, treatment: e.target.value })} required style={inputStyle} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
          <div>
            <label style={labelStyle}>{t("Medications:", "ادویات:")}</label>
            <input type="text" value={visitForm.medications} onChange={(e) => setVisitForm({ ...visitForm, medications: e.target.value })} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>{t("Veterinarian:", "ویٹرینیرین:")}</label>
            <input type="text" value={visitForm.veterinarianName} onChange={(e) => setVisitForm({ ...visitForm, veterinarianName: e.target.value })} style={inputStyle} />
          </div>
        </div>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Notes:", "نوٹس:")}</label>
          <input type="text" value={visitForm.notes} onChange={(e) => setVisitForm({ ...visitForm, notes: e.target.value })} style={inputStyle} />
        </div>
        <button type="submit" style={{ width: "100%", padding: "10px 16px", backgroundColor: "#2563eb", color: "#fff", borderRadius: "6px", border: "none", fontSize: "14px", fontWeight: "500", cursor: "pointer" }}>
          {t("Add Visit", "وزٹ شامل کریں")}
        </button>
      </form>

      <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", margin: "32px 0 16px" }}>
        {t("Recent Visits", "حالیہ وزٹس")} ({visits.length})
      </h2>
      <ul style={{ display: "flex", flexDirection: "column", gap: "12px", listStyle: "none", padding: 0 }}>
        {visits.length === 0 ? (
          <li style={{ color: "#94a3b8", padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", textAlign: "center" }}>
            {t("No visits recorded yet.", "ابھی کوئی وزٹ درج نہیں ہوئی.")}
          </li>
        ) : (
          visits.map((visit) => (
            <li key={visit.id} style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155" }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                <span style={{ fontSize: "15px", fontWeight: "600", color: "#f1f5f9" }}>
                  🐾 {animalName(visit.animalId)}
                </span>
                <span style={{ fontSize: "13px", color: "#94a3b8" }}>
                  {visit.visitDate ? new Date(visit.visitDate).toLocaleDateString() : ""}
                </span>
              </div>
              <div style={{ fontSize: "14px", color: "#cbd5e1" }}>
                <strong>{t("Diagnosis", "تشخیص")}:</strong> {visit.diagnosis}
              </div>
              <div style={{ fontSize: "14px", color: "#cbd5e1" }}>
                <strong>{t("Treatment", "علاج")}:</strong> {visit.treatment}
              </div>
              {visit.veterinarianName && (
                <div style={{ fontSize: "13px", color: "#94a3b8", marginTop: "4px" }}>
                  🩺 {visit.veterinarianName}
                </div>
              )}
            </li>
          ))
        )}
      </ul>
    </div>
  );
};

export default Records;
