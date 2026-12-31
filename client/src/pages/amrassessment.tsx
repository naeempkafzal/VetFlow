import { useEffect, useState } from "react";

interface AmrFlag {
  animalId: number;
  animalName: string;
  count: number;
  windowDays: number;
}

const AMRAssessment = ({ language = "en" }: { language?: string }) => {
  const t = (en: string, ur: string) => language === "en" ? en : ur;
  const [flags, setFlags] = useState<AmrFlag[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/records/amr-flags")
      .then(async (response) => {
        if (!response.ok) throw new Error((await response.json()).error || "Unable to load AMR flags.");
        return response.json() as Promise<AmrFlag[]>;
      })
      .then((data) => { if (active) setFlags(data); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Unable to load AMR flags."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 24, color: "#f1f5f9" }}>
      <h1>{t("Antibiotic exposure review", "اینٹی بایوٹک استعمال کا جائزہ")}</h1>
      <p style={{ color: "#cbd5e1" }}>{t("This list flags repeated antibiotic mentions in recent visit records. It is a review prompt, not an antimicrobial-resistance diagnosis or prescribing recommendation.", "یہ فہرست حالیہ وزٹ ریکارڈز میں اینٹی بایوٹک کے بار بار ذکر کو نمایاں کرتی ہے۔ یہ طبی جائزے کی یاد دہانی ہے، مزاحمت کی تشخیص یا دوا تجویز کرنے کی ہدایت نہیں۔")}</p>
      {loading && <p role="status">{t("Loading records…", "ریکارڈ لوڈ ہو رہے ہیں…")}</p>}
      {error && <p role="alert" style={{ color: "#fca5a5" }}>{error}</p>}
      {!loading && !error && flags.length === 0 && <p>{t("No animals are currently flagged by the configured repeat-mention rule.", "موجودہ اصول کے تحت کسی جانور کو بار بار ذکر کے لیے نشان زد نہیں کیا گیا۔")}</p>}
      {!loading && !error && flags.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 12 }}>
          {flags.map((flag) => (
            <li key={flag.animalId} style={{ padding: 16, background: "#1e293b", border: "1px solid #334155", borderRadius: 8 }}>
              <strong>{flag.animalName}</strong> <span>#{flag.animalId}</span>
              <p style={{ marginBottom: 0 }}>{t(`${flag.count} antibiotic-related visits mentioned within ${flag.windowDays} days. Review the record and confirm clinical context.`, `${flag.windowDays} دن میں اینٹی بایوٹک سے متعلق ${flag.count} وزٹس کا ذکر ہے۔ ریکارڈ اور طبی صورتحال کا جائزہ لیں۔`)}</p>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
};

export default AMRAssessment;
