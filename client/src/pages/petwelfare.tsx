import { useState } from "react";

const PetWelfare = ({ language = "en" }: { language?: string }) => {
  const t = (en: string, ur: string) => language === "en" ? en : ur;
  const domains = [
    ["food", "Food and water access", "خوراک اور پانی کی دستیابی"],
    ["comfort", "Comfort, shelter and rest", "آرام، پناہ اور نیند"],
    ["health", "Signs of pain, injury or illness", "درد، چوٹ یا بیماری کی علامات"],
    ["behavior", "Ability to move and show normal behavior", "حرکت اور معمول کے رویّے کی صلاحیت"],
    ["distress", "Fear, stress or social distress", "خوف، دباؤ یا سماجی پریشانی"],
  ] as const;
  const [observed, setObserved] = useState<string[]>([]);

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 24, color: "#f1f5f9" }}>
      <h1>{t("Animal welfare observation checklist", "جانوروں کی فلاح کا مشاہداتی جائزہ")}</h1>
      <p style={{ color: "#cbd5e1" }}>{t("Use these prompts to record areas that need follow-up. This checklist is not a validated score or a substitute for veterinary assessment.", "ان نکات سے مزید توجہ کے شعبے نوٹ کریں۔ یہ فہرست تصدیق شدہ اسکور یا ویٹرنری معائنے کا متبادل نہیں ہے۔")}</p>
      <section aria-label={t("Observation domains", "مشاہدے کے شعبے")} style={{ display: "grid", gap: 12 }}>
        {domains.map(([id, en, ur]) => (
          <label key={id} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: 16, background: "#1e293b", border: "1px solid #334155", borderRadius: 8 }}>
            <input type="checkbox" checked={observed.includes(id)} onChange={(event) => setObserved((current) => event.target.checked ? [...current, id] : current.filter((value) => value !== id))} />
            <span>{t(en, ur)}</span>
          </label>
        ))}
      </section>
      {observed.length > 0 && (
        <section aria-live="polite" style={{ marginTop: 20, padding: 16, background: "#422006", color: "#fde68a", borderRadius: 8 }}>
          <strong>{t("Areas marked for follow-up", "مزید جائزے کے لیے نشان زد شعبے")}</strong>
          <ul>{domains.filter(([id]) => observed.includes(id)).map(([, en, ur]) => <li key={en}>{t(en, ur)}</li>)}</ul>
          <p>{t("If the animal appears in pain, is injured, cannot access water, or has sudden behavior changes, contact a veterinarian promptly.", "اگر جانور درد میں ہو، زخمی ہو، پانی تک رسائی نہ ہو یا رویّے میں اچانک تبدیلی ہو تو جلد ویٹرنری ڈاکٹر سے رابطہ کریں۔")}</p>
        </section>
      )}
    </main>
  );
};

export default PetWelfare;
