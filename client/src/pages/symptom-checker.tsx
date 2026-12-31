import { useState } from "react";
import { diseases, getCommonSymptoms } from "@/lib/disease-knowledge";

const speciesOptions = [
  ["cow", "Cow", "گائے"],
  ["buffalo", "Buffalo", "بھینس"],
  ["goat", "Goat", "بکری"],
  ["dog", "Dog", "کتا"],
  ["cat", "Cat", "بلی"],
] as const;

const SymptomChecker = ({ language = "en" }: { language?: string }) => {
  const t = (en: string, ur: string) => language === "en" ? en : ur;
  const [species, setSpecies] = useState("");
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [results, setResults] = useState<any[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const symptoms = species ? getCommonSymptoms(species) : [];
  const symptomUrdu = (symptom: string) => {
    const entry = diseases.find((disease) => disease.symptoms.includes(symptom) && disease.symptomsUrdu?.length);
    return entry?.symptomsUrdu?.[entry.symptoms.indexOf(symptom)] || symptom;
  };

  const compare = (event: React.FormEvent) => {
    event.preventDefault();
    if (!species || selectedSymptoms.length === 0) {
      setError(t("Select a species and at least one observed symptom.", "نوع اور کم از کم ایک دیکھی گئی علامت منتخب کریں۔"));
      return;
    }
    setError("");
    setSubmitted(true);
    const matches = diseases
      .filter((disease) => disease.species.includes(species))
      .map((disease) => ({
        name: language === "en" ? disease.name : disease.nameUrdu,
        matches: selectedSymptoms.filter((selected) => disease.symptoms.some((symptom) => symptom.toLowerCase().includes(selected.toLowerCase()))).length,
      }))
      .filter((disease) => disease.matches > 0)
      .sort((a, b) => b.matches - a.matches);
    setResults(matches);
  };

  return (
    <main style={{ maxWidth: 1000, margin: "0 auto", padding: 24, color: "#f1f5f9" }}>
      <h1>{t("Symptom reference", "علامات کا حوالہ")}</h1>
      <p style={{ color: "#cbd5e1" }}>{t("Compare observed symptoms with a local reference list. Match counts are not probabilities, diagnoses, or prescribing advice.", "دیکھی گئی علامات کا مقامی فہرست سے تقابل کریں۔ مماثلت کی تعداد امکان، تشخیص یا دوا تجویز کرنے کی ہدایت نہیں ہے۔")}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 20 }}>
        <form onSubmit={compare} style={{ padding: 20, background: "#1e293b", borderRadius: 8 }}>
          <label htmlFor="species">{t("Species", "نوع")}</label>
          <select id="species" value={species} required onChange={(event) => { setSpecies(event.target.value); setSelectedSymptoms([]); setResults([]); setSubmitted(false); setError(""); }} style={{ display: "block", width: "100%", padding: 9, margin: "8px 0 18px", background: "#0f172a", color: "#f1f5f9" }}>
            <option value="">{t("Select…", "منتخب کریں…")}</option>
            {speciesOptions.map(([value, en, ur]) => <option key={value} value={value}>{t(en, ur)}</option>)}
          </select>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ marginBottom: 10 }}>{t("Observed symptoms", "دیکھی گئی علامات")}</legend>
            {!species && <p style={{ color: "#94a3b8" }}>{t("Choose a species first.", "پہلے نوع منتخب کریں۔")}</p>}
            {symptoms.map((symptom) => (
              <label key={symptom} style={{ display: "flex", gap: 8, alignItems: "center", margin: "8px 0" }}>
                <input type="checkbox" checked={selectedSymptoms.includes(symptom)} onChange={(event) => setSelectedSymptoms((current) => event.target.checked ? [...current, symptom] : current.filter((value) => value !== symptom))} />
                {language === "en" ? symptom : symptomUrdu(symptom)}
              </label>
            ))}
          </fieldset>
          {error && <p role="alert" style={{ color: "#fca5a5" }}>{error}</p>}
          <button type="submit" style={{ width: "100%", padding: 10, marginTop: 12 }}>{t("Compare symptoms", "علامات کا تقابل کریں")}</button>
        </form>
        <section aria-live="polite" style={{ minHeight: 180 }}>
          {!submitted && <p style={{ padding: 20, background: "#1e293b", borderRadius: 8 }}>{t("Choose a species and symptoms to see text matches.", "متنی مماثلت دیکھنے کے لیے نوع اور علامات منتخب کریں۔")}</p>}
          {submitted && results.length === 0 && <p>{t("No reference entries matched. This does not rule out illness; contact a veterinarian if concerned.", "فہرست میں کوئی مماثلت نہیں ملی۔ اس سے بیماری خارج نہیں ہوتی؛ تشویش ہو تو ویٹرنری ڈاکٹر سے رابطہ کریں۔")}</p>}
          {results.length > 0 && <>
            <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
              {results.map((result) => <li key={result.name} style={{ padding: 16, background: "#1e293b", border: "1px solid #334155", borderRadius: 8 }}><strong>{result.name}</strong><div style={{ color: "#94a3b8", marginTop: 6 }}>{result.matches} {t("text matches (not a probability)", "متنی مماثلتیں (امکان نہیں)")}</div></li>)}
            </ul>
            <p style={{ padding: 12, background: "#422006", color: "#fde68a", borderRadius: 8 }}>{t("This tool cannot identify disease or select treatment. Do not use the matches to choose medication. Arrange veterinary assessment, especially for severe or worsening signs.", "یہ آلہ بیماری کی شناخت یا علاج منتخب نہیں کر سکتا۔ دوا چننے کے لیے مماثلت استعمال نہ کریں۔ شدید یا بڑھتی علامات میں ویٹرنری معائنہ کروائیں۔")}</p>
          </>}
        </section>
      </div>
    </main>
  );
};

export default SymptomChecker;
