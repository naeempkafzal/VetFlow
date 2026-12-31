import React, { useState } from "react";

const FarmCalculator: React.FC<{ language: string }> = ({ language }) => {
  const t = (en: string, ur: string) => language === "en" ? en : ur;
  const [daysIll, setDaysIll] = useState(0);
  const [milkYield, setMilkYield] = useState(0);
  const [lossPercent, setLossPercent] = useState(0);
  const [loss, setLoss] = useState<number | null>(null);
  const [error, setError] = useState("");

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (![daysIll, milkYield, lossPercent].every(Number.isFinite) || daysIll < 0 || milkYield < 0 || lossPercent < 0 || lossPercent > 100) {
      setError(t("Use non-negative values and a reduction between 0 and 100 percent.", "صفر یا زیادہ اعداد اور 0 سے 100 فیصد تک کمی درج کریں۔"));
      return;
    }
    setError("");
    setLoss(daysIll * milkYield * (lossPercent / 100));
  };

  const fieldStyle: React.CSSProperties = { marginTop: 4, padding: 8, width: "100%", boxSizing: "border-box", border: "1px solid #334155", borderRadius: 4, backgroundColor: "#0f172a", color: "#f1f5f9" };
  const labelStyle: React.CSSProperties = { display: "block", marginBottom: 4, color: "#cbd5e1" };

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 24, color: "#f1f5f9" }}>
      <h1>{t("Farm yield estimate", "فارم کی پیداوار کا تخمینہ")}</h1>
      <p style={{ color: "#cbd5e1" }}>{t("Formula: days affected × usual daily yield × your estimated reduction percentage. The reduction is your assumption; this is not a veterinary or production forecast.", "فارمولا: متاثرہ دن × معمول کی روزانہ پیداوار × آپ کے اندازے کے مطابق کمی۔ کمی آپ کا مفروضہ ہے؛ یہ ویٹرنری یا پیداواری پیش گوئی نہیں۔")}</p>
      <form onSubmit={handleSubmit} style={{ padding: 24, background: "#1e293b", borderRadius: 8 }}>
        <label htmlFor="days-ill" style={labelStyle}>{t("Days affected", "متاثرہ دن")}</label>
        <input id="days-ill" type="number" min="0" step="1" value={daysIll} onChange={(event) => setDaysIll(Number(event.target.value) || 0)} required style={{ ...fieldStyle, marginBottom: 16 }} />
        <label htmlFor="daily-yield" style={labelStyle}>{t("Usual daily milk yield (liters)", "معمول کی روزانہ دودھ کی پیداوار (لیٹر)")}</label>
        <input id="daily-yield" type="number" min="0" step="any" value={milkYield} onChange={(event) => setMilkYield(Number(event.target.value) || 0)} required style={{ ...fieldStyle, marginBottom: 16 }} />
        <label htmlFor="yield-reduction" style={labelStyle}>{t("Estimated reduction (%) — your estimate", "تخمینی کمی (%) — آپ کا اندازہ")}</label>
        <input id="yield-reduction" type="number" min="0" max="100" step="any" value={lossPercent} onChange={(event) => setLossPercent(Number(event.target.value) || 0)} required style={{ ...fieldStyle, marginBottom: 16 }} />
        {error && <p role="alert" style={{ color: "#fca5a5" }}>{error}</p>}
        <button type="submit" style={{ width: "100%", padding: 10 }}>{t("Calculate estimate", "تخمینہ لگائیں")}</button>
      </form>
      {loss !== null && <p role="status" style={{ marginTop: 20, padding: 16, background: "#1e293b", borderRadius: 8 }}>{t(`Estimated milk not produced: ${loss.toFixed(2)} liters.`, `تخمینی غیر حاصل شدہ دودھ: ${loss.toFixed(2)} لیٹر۔`)}</p>}
    </main>
  );
};

export default FarmCalculator;
