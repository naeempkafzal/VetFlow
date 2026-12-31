import { useState, useEffect, FormEvent } from "react";
import { whatsappLink, formatPKR } from "@/lib/whatsapp";
import type { AppointmentPrefill } from "../App";

interface Animal {
  id?: number;
  ownerId?: number | null;
  name?: string;
  ownerName?: string;
  ownerContact?: string;
  species?: string;
  breed?: string;
  location?: string;
  age?: number;
  weight?: string | null;
  weightUnit?: string | null;
  priorHistory?: string | null;
}

interface Owner {
  id: number;
  name: string;
  phone?: string | null;
  area?: string | null;
  animalCount?: number;
  runningBalance?: number;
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
  amrWarning?: { flagged: boolean; count: number } | null;
}

interface Attachment {
  id: number;
  visitId: number;
  fileName: string;
  mimeType: string;
  data: string;
}

interface AmrFlag {
  animalId: number;
  animalName: string;
  count: number;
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
  maxWidth: "560px",
  marginBottom: "32px",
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

const Records = ({
  language = "en",
  onBookFollowUp,
}: {
  language?: string;
  onBookFollowUp?: (prefill: AppointmentPrefill) => void;
}) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [tab, setTab] = useState<"animals" | "owners">("animals");
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [owners, setOwners] = useState<Owner[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [amrFlags, setAmrFlags] = useState<Record<number, AmrFlag>>({});
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [ownerSearch, setOwnerSearch] = useState("");

  // animal intake form (owner select or inline new-owner fields)
  const [form, setForm] = useState({
    name: "", species: "", breed: "", age: "", weight: "", weightUnit: "kg",
    location: "", priorHistory: "", lastVaccineDate: "",
    ownerId: "", newOwnerName: "", newOwnerPhone: "", newOwnerArea: "",
  });

  const [ownerForm, setOwnerForm] = useState({ name: "", phone: "", area: "" });
  const [visitForm, setVisitForm] = useState({ animalId: "", symptoms: "", diagnosis: "", treatment: "", medications: "", notes: "", veterinarianName: "" });

  // attachments
  const [expandedVisit, setExpandedVisit] = useState<number | null>(null);
  const [attachments, setAttachments] = useState<Record<number, Attachment[]>>({});
  const [visitFile, setVisitFile] = useState<File | null>(null);

  const loadAll = async () => {
    try {
      const [animalsRes, visitsRes, ownersRes, amrRes] = await Promise.all([
        fetch("/api/records"),
        fetch("/api/visit-records"),
        fetch("/api/owners"),
        fetch("/api/records/amr-flags"),
      ]);
      if (animalsRes.ok) setAnimals(await animalsRes.json());
      if (visitsRes.ok) setVisits(await visitsRes.json());
      if (ownersRes.ok) setOwners(await ownersRes.json());
      if (amrRes.ok) {
        const flags: AmrFlag[] = await amrRes.json();
        setAmrFlags(Object.fromEntries(flags.map((f) => [f.animalId, f])));
      }
    } catch (err) {
      console.error("Fetch error:", err);
      setError(t("Failed to load records", "ریکارڈز لوڈ نہیں ہو سکے"));
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAnimalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const usingNewOwner = form.ownerId === "new";
    if (usingNewOwner && !form.newOwnerName.trim()) {
      setError(t("Enter the new owner's name.", "نئے مالک کا نام لکھیں۔"));
      return;
    }
    try {
      const res = await fetch("/api/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          species: form.species,
          breed: form.breed || undefined,
          age: form.age || undefined,
          weight: form.weight || undefined,
          weightUnit: form.weightUnit,
          location: form.location || undefined,
          priorHistory: form.priorHistory || undefined,
          lastVaccineDate: form.lastVaccineDate || undefined,
          ownerId: !usingNewOwner && form.ownerId ? form.ownerId : undefined,
          ownerName: usingNewOwner ? form.newOwnerName : undefined,
          ownerContact: usingNewOwner ? form.newOwnerPhone : undefined,
          ownerArea: usingNewOwner ? form.newOwnerArea : undefined,
        }),
      });
      if (!res.ok) {
        const b = await res.json();
        throw new Error(b.error || "Failed to add animal");
      }
      setForm({ ...form, name: "", species: "", breed: "", age: "", weight: "", priorHistory: "", lastVaccineDate: "" });
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleOwnerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch("/api/owners", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ownerForm),
      });
      if (!res.ok) {
        const b = await res.json();
        throw new Error(b.error || "Failed to add owner");
      }
      setOwnerForm({ name: "", phone: "", area: "" });
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleVisitSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch("/api/visit-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...visitForm, animalId: parseInt(visitForm.animalId) }),
      });
      if (!res.ok) {
        const b = await res.json();
        throw new Error(b.error || "Failed to add visit");
      }
      const record: Visit = await res.json();
      setVisitForm({ ...visitForm, animalId: "", symptoms: "", diagnosis: "", treatment: "", medications: "", notes: "" });
      await loadAll();
      if (record.amrWarning?.flagged) {
        setError(`⚠️ ${t("AMR flag: repeated antibiotic use within the window for this animal.", "AMR الرٹ: اس جانور کو دی گئی مدت میں بار بار اینٹی بائیوٹک دی گئی ہے۔")}`);
      }
      if (visitFile && record.id) {
        await uploadAttachment(record.id, visitFile);
        setVisitFile(null);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const uploadAttachment = async (visitId: number, file: File) => {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    const res = await fetch(`/api/visit-records/${visitId}/attachments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileName: file.name, data: dataUrl }),
    });
    if (!res.ok) {
      const b = await res.json().catch(() => ({ error: "Upload failed" }));
      setError(b.error || "Upload failed");
      return;
    }
    await loadAttachments(visitId);
  };

  const loadAttachments = async (visitId: number) => {
    const res = await fetch(`/api/visit-records/${visitId}/attachments`);
    if (res.ok) {
      const rows: Attachment[] = await res.json();
      setAttachments((cur) => ({ ...cur, [visitId]: rows }));
    }
  };

  const toggleVisit = async (visitId: number) => {
    if (expandedVisit === visitId) {
      setExpandedVisit(null);
      return;
    }
    setExpandedVisit(visitId);
    if (!attachments[visitId]) await loadAttachments(visitId);
  };

  const animalName = (id?: number) => animals.find((a) => a.id === id)?.name || `#${id ?? "?"}`;

  // Search matches animal name, owner name, or owner phone (solo-operator lookup)
  const matches = (a: Animal) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return [a.name, a.ownerName, a.ownerContact, a.species].some((f) => (f ?? "").toLowerCase().includes(q));
  };
  const filteredAnimals = animals.filter(matches);

  const filteredOwners = owners.filter((o) => {
    if (!ownerSearch.trim()) return true;
    const q = ownerSearch.trim().toLowerCase();
    return [o.name, o.phone, o.area].some((f) => (f ?? "").toLowerCase().includes(q));
  });

  return (
    <div style={{ padding: "32px 16px", maxWidth: "1280px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", color: "#f1f5f9", marginBottom: "8px" }}>
        {t("Patient & Client Records", "جانور اور مالک کے ریکارڈز")}
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "24px" }}>
        {t("Register owners and animals, keep complete medical visit histories", "مالک اور جانور رجسٹر کریں اور مکمل طبی ہسٹری رکھیں")}
      </p>

      {/* tabs */}
      <div style={{ display: "flex", gap: "8px", marginBottom: "24px" }}>
        {([[
"animals", `🐾 ${t("Animals", "جانور")}`], ["owners", `👤 ${t("Owners", "مالکان")}`]] as const).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            style={{ ...btn(tab === key ? "#2563eb" : "#334155"), padding: "8px 20px" }}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div style={{ ...cardStyle, backgroundColor: "#7f1d1d", maxWidth: "none" }}>
          {error.startsWith("⚠️") ? error : `❌ ${error}`}
        </div>
      )}

      {tab === "animals" && (
        <>
          {/* search */}
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("🔍 Search by animal, owner name or phone…", "🔍 جانور، مالک کے نام یا فون سے تلاش…")}
            style={{ ...inputStyle, maxWidth: "420px", marginBottom: "24px" }}
          />

          <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
            {t("Register New Animal", "نیا جانور رجسٹر کریں")}
          </h2>
          <form onSubmit={handleAnimalSubmit} style={cardStyle}>
            <div style={{ marginBottom: "16px" }}>
              <label style={labelStyle}>{t("Owner:", "مالک:")}</label>
              <select value={form.ownerId} onChange={(e) => setForm({ ...form, ownerId: e.target.value })} style={inputStyle}>
                <option value="">{t("— select existing owner —", "— موجودہ مالک منتخب کریں —")}</option>
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}{o.phone ? ` (${o.phone})` : ""}
                  </option>
                ))}
                <option value="new">{t("+ New owner…", "+ نئے مالک…")}</option>
              </select>
            </div>

            {form.ownerId === "new" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px", marginBottom: "16px" }}>
                <div>
                  <label style={labelStyle}>{t("Owner name:", "مالک کا نام:")}</label>
                  <input type="text" value={form.newOwnerName} onChange={(e) => setForm({ ...form, newOwnerName: e.target.value })} style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>{t("Owner phone:", "مالک کا فون:")}</label>
                  <input type="text" value={form.newOwnerPhone} onChange={(e) => setForm({ ...form, newOwnerPhone: e.target.value })} placeholder="Owner phone number" style={inputStyle} />
                </div>
                <div>
                  <label style={labelStyle}>{t("Area / locality:", "علاقہ:")}</label>
                  <input type="text" value={form.newOwnerArea} onChange={(e) => setForm({ ...form, newOwnerArea: e.target.value })} placeholder="Area / locality" style={inputStyle} />
                </div>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginBottom: "16px" }}>
              <div>
                <label style={labelStyle}>{t("Name:", "نام:")}</label>
                <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>{t("Species:", "نوع:")}</label>
                <input type="text" value={form.species} onChange={(e) => setForm({ ...form, species: e.target.value })} required placeholder="cow / buffalo / goat / dog / cat" style={inputStyle} />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginBottom: "16px" }}>
              <div>
                <label style={labelStyle}>{t("Breed:", "نسل:")}</label>
                <input type="text" value={form.breed} onChange={(e) => setForm({ ...form, breed: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>{t("Age (years):", "عمر (برس):")}</label>
                <input type="number" min="0" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>{t("Weight:", "وزن:")}</label>
                <div style={{ display: "flex", gap: "8px" }}>
                  <input type="number" min="0" step="0.01" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} placeholder="25.5" style={inputStyle} />
                  <select value={form.weightUnit} onChange={(e) => setForm({ ...form, weightUnit: e.target.value })} style={{ ...inputStyle, width: "90px" }}>
                    <option value="kg">kg</option>
                    <option value="g">g</option>
                    <option value="lb">lb</option>
                  </select>
                </div>
              </div>
            </div>
            <div style={{ marginBottom: "16px" }}>
              <label style={labelStyle}>{t("Location:", "مقام:")}</label>
              <input type="text" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Punjab" style={inputStyle} />
            </div>

            {/* Prior history intake block */}
            <div style={{ border: "1px dashed #475569", borderRadius: "8px", padding: "12px", marginBottom: "16px" }}>
              <p style={{ margin: "0 0 8px", fontSize: "13px", color: "#94a3b8" }}>
                {t("Prior history (optional — anything known before first registration)", "پہلے سے معلوم ہسٹری (اختیاری)")}
              </p>
              <textarea
                value={form.priorHistory}
                onChange={(e) => setForm({ ...form, priorHistory: e.target.value })}
                rows={2}
                placeholder={t("e.g. Treated for mastitis in 2024 at another clinic…", "مثلاً 2024 میں مستٹس کا علاج…")}
                style={inputStyle}
              />
              <div style={{ marginTop: "8px" }}>
                <label style={{ ...labelStyle, fontSize: "13px" }}>{t("Last vaccine date (if known):", "آخری ویکسین کی تاریخ (اگر معلوم ہو):")}</label>
                <input type="date" value={form.lastVaccineDate} onChange={(e) => setForm({ ...form, lastVaccineDate: e.target.value })} style={{ ...inputStyle, maxWidth: "200px" }} />
              </div>
            </div>

            <button type="submit" style={{ ...btn("#2563eb"), width: "100%", padding: "10px 16px", fontSize: "14px" }}>
              {t("Add Animal", "جانور شامل کریں")}
            </button>
          </form>

          <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", margin: "32px 0 16px" }}>
            {t("Registered Animals", "رجسٹرڈ جانور")} ({filteredAnimals.length})
          </h2>
          <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: "16px", listStyle: "none", padding: 0 }}>
            {filteredAnimals.length === 0 ? (
              <li style={{ color: "#94a3b8", padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px" }}>
                {t("No matching animals.", "کوئی جانور نہیں ملا.")}
              </li>
            ) : (
              filteredAnimals.map((animal) => {
                const amr = amrFlags[animal.id!];
                return (
                  <li key={animal.id} style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155" }}>
                    <div style={{ fontSize: "16px", fontWeight: "600", color: "#f1f5f9", marginBottom: "4px" }}>
                      #{animal.id} · {animal.name}
                    </div>
                    <div style={{ fontSize: "13px", color: "#cbd5e1" }}>
                      {animal.species}
                      {animal.breed ? ` (${animal.breed})` : ""}
                      {animal.weight ? ` · ${parseFloat(animal.weight)} ${animal.weightUnit || "kg"}` : ""}
                    </div>
                    <div style={{ fontSize: "13px", color: "#94a3b8", marginTop: "8px" }}>
                      👤 {animal.ownerName}
                      {animal.location ? ` · 📍 ${animal.location}` : ""}
                    </div>
                    {amr && (
                      <div style={{ marginTop: "8px", fontSize: "12px", fontWeight: "600", color: "#fb923c", backgroundColor: "#431407", border: "1px solid #9a3412", borderRadius: "6px", padding: "4px 8px", display: "inline-block" }}>
                        ⚠️ {t("Repeat antibiotics", "بار بار اینٹی بائیوٹک")} ×{amr.count}
                      </div>
                    )}
                  </li>
                );
              })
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
                <input type="text" value={visitForm.medications} onChange={(e) => setVisitForm({ ...visitForm, medications: e.target.value })} placeholder="Oxytetracycline 2 vials" style={inputStyle} />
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
            <div style={{ marginBottom: "16px" }}>
              <label style={labelStyle}>{t("Attach report (lab / X-ray, optional):", "رپورٹ منسلک کریں (اختیاری):")}</label>
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => setVisitFile(e.target.files?.[0] ?? null)}
                style={{ ...inputStyle, padding: "6px" }}
              />
            </div>
            <button type="submit" style={{ ...btn("#2563eb"), width: "100%", padding: "10px 16px", fontSize: "14px" }}>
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
                  {expandedVisit === visit.id && (
                    <div style={{ marginTop: "8px", borderTop: "1px solid #334155", paddingTop: "8px", fontSize: "13px", color: "#cbd5e1" }}>
                      {visit.symptoms && <div><strong>{t("Symptoms", "علامات")}:</strong> {visit.symptoms}</div>}
                      <div><strong>{t("Treatment", "علاج")}:</strong> {visit.treatment}</div>
                      {visit.medications && <div><strong>{t("Medications", "ادویات")}:</strong> {visit.medications}</div>}
                      {visit.notes && <div><strong>{t("Notes", "نوٹس")}:</strong> {visit.notes}</div>}
                      {visit.veterinarianName && <div>🩺 {visit.veterinarianName}</div>}

                      {/* attachments */}
                      <div style={{ marginTop: "8px" }}>
                        <strong>📎 {t("Files", "فائلیں")}:</strong>
                        <ul style={{ margin: "6px 0 0", paddingLeft: "18px" }}>
                          {(attachments[visit.id!] ?? []).map((att) => (
                            <li key={att.id} style={{ fontSize: "12px" }}>
                              <a href={att.data} target="_blank" rel="noreferrer" style={{ color: "#38bdf8" }}>
                                {att.mimeType.startsWith("image/") ? "🖼" : "📄"} {att.fileName}
                              </a>
                            </li>
                          ))}
                          {(attachments[visit.id!] ?? []).length === 0 && (
                            <li style={{ fontSize: "12px", color: "#64748b" }}>{t("No files attached.", "کوئی فائل منسلک نہیں۔")}</li>
                          )}
                        </ul>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={(e) => e.target.files?.[0] && uploadAttachment(visit.id!, e.target.files[0])}
                          style={{ marginTop: "6px", fontSize: "12px", color: "#94a3b8" }}
                        />
                      </div>
                    </div>
                  )}
                  <div style={{ display: "flex", gap: "8px", marginTop: "10px", flexWrap: "wrap" }}>
                    <button onClick={() => toggleVisit(visit.id!)} style={btn("#334155")}>
                      {expandedVisit === visit.id ? t("Hide details", "تفصیل چھپائیں") : t("Details & files", "تفصیل اور فائلیں")}
                    </button>
                    {onBookFollowUp && (
                      <button
                        onClick={() => {
                          const animal = animals.find((a) => a.id === visit.animalId);
                          onBookFollowUp({
                            animalId: visit.animalId ?? null,
                            ownerName: animal?.ownerName ?? null,
                            reason: `Follow-up: ${visit.diagnosis}`,
                          });
                        }}
                        style={btn("#0e7490")}
                      >
                        📅 {t("Book follow-up", "فالو اپ بک کریں")}
                      </button>
                    )}
                  </div>
                </li>
              ))
            )}
          </ul>
        </>
      )}

      {tab === "owners" && (
        <>
          <input
            type="text"
            value={ownerSearch}
            onChange={(e) => setOwnerSearch(e.target.value)}
            placeholder={t("🔍 Search owners by name, phone or area…", "🔍 نام، فون یا علاقے سے تلاش…")}
            style={{ ...inputStyle, maxWidth: "420px", marginBottom: "24px" }}
          />

          <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
            {t("Register New Owner", "نیا مالک رجسٹر کریں")}
          </h2>
          <form onSubmit={handleOwnerSubmit} style={cardStyle}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px", marginBottom: "16px" }}>
              <div>
                <label style={labelStyle}>{t("Name:", "نام:")}</label>
                <input type="text" value={ownerForm.name} onChange={(e) => setOwnerForm({ ...ownerForm, name: e.target.value })} required style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>{t("Phone:", "فون:")}</label>
                <input type="text" value={ownerForm.phone} onChange={(e) => setOwnerForm({ ...ownerForm, phone: e.target.value })} placeholder="Owner phone number" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>{t("Area:", "علاقہ:")}</label>
                <input type="text" value={ownerForm.area} onChange={(e) => setOwnerForm({ ...ownerForm, area: e.target.value })} placeholder="Area / locality" style={inputStyle} />
              </div>
            </div>
            <button type="submit" style={{ ...btn("#2563eb"), padding: "10px 16px", fontSize: "14px" }}>
              {t("Add Owner", "مالک شامل کریں")}
            </button>
          </form>

          <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", margin: "32px 0 16px" }}>
            {t("Owners", "مالکان")} ({filteredOwners.length})
          </h2>
          <ul style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: "16px", listStyle: "none", padding: 0 }}>
            {filteredOwners.length === 0 ? (
              <li style={{ color: "#94a3b8", padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px" }}>
                {t("No matching owners.", "کوئی مالک نہیں ملا.")}
              </li>
            ) : (
              filteredOwners.map((owner) => {
                const wa = owner.phone ? whatsappLink(owner.phone, "") : null;
                const theirAnimals = animals.filter((a) => a.ownerId === owner.id);
                return (
                  <li key={owner.id} style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155" }}>
                    <div style={{ fontSize: "16px", fontWeight: "600", color: "#f1f5f9" }}>
                      👤 {owner.name}
                    </div>
                    <div style={{ fontSize: "13px", color: "#cbd5e1", marginTop: "4px" }}>
                      {owner.phone || t("no phone saved", "کوئی فون محفوظ نہیں")}
                      {owner.area ? ` · 📍 ${owner.area}` : ""}
                    </div>
                    <div style={{ fontSize: "13px", color: "#94a3b8", marginTop: "6px" }}>
                      {t("Animals", "جانور")}: {owner.animalCount ?? theirAnimals.length}
                      {theirAnimals.length > 0 && ` (${theirAnimals.map((a) => a.name).join(", ")})`}
                    </div>
                    <div style={{ fontSize: "13px", marginTop: "6px" }}>
                      <strong style={{ color: (owner.runningBalance ?? 0) > 0 ? "#fbbf24" : "#4ade80" }}>
                        {t("Balance due", "ادائیگی باقی")}: {formatPKR(owner.runningBalance ?? 0)}
                      </strong>
                    </div>
                    {wa && (
                      <a href={wa} target="_blank" rel="noreferrer" style={{ ...btn("#25d366"), textDecoration: "none", display: "inline-block", marginTop: "10px", fontSize: "12px" }}>
                        💬 WhatsApp
                      </a>
                    )}
                  </li>
                );
              })
            )}
          </ul>
        </>
      )}
    </div>
  );
};

export default Records;
