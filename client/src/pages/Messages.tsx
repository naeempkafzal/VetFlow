import { useState, useEffect } from "react";
import { whatsappLink } from "@/lib/whatsapp";

interface OwnerMessage {
  id: number;
  animalId?: number | null;
  billId?: number | null;
  ownerName?: string | null;
  phone: string;
  type: string; // 'vaccination' | 'appointment' | 'payment' | 'custom'
  message: string;
  status: string; // 'draft' | 'sent'
  languageMode?: string | null; // URDU_SCRIPT | ROMAN_URDU | ENGLISH
  createdAt?: string;
  whatsappLink?: string | null;
}

interface Animal {
  id?: number;
  name?: string;
  ownerName?: string;
  ownerContact?: string;
  species?: string;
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

const typeMeta: Record<string, { emoji: string; label: string }> = {
  vaccination: { emoji: "💉", label: "Vaccination reminder" },
  appointment: { emoji: "📅", label: "Appointment reminder" },
  payment: { emoji: "💰", label: "Payment reminder" },
  custom: { emoji: "✏️", label: "Custom message" },
};

const Messages = ({ language }: { language: string }) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [messages, setMessages] = useState<OwnerMessage[]>([]);
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [autoSend, setAutoSend] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [compose, setCompose] = useState({ animalId: "", phone: "", message: "" });
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [msgRes, aniRes, cfgRes] = await Promise.all([
        fetch("/api/messages"),
        fetch("/api/records"),
        fetch("/api/messages/config"),
      ]);
      if (msgRes.ok) setMessages(await msgRes.json());
      if (aniRes.ok) setAnimals(await aniRes.json());
      if (cfgRes.ok) setAutoSend((await cfgRes.json()).autoSend === true);
    } catch (err) {
      console.error("Messages fetch error:", err);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const pickAnimal = (id: string) => {
    const animal = animals.find((a) => String(a.id) === id);
    setCompose({
      animalId: id,
      phone: animal?.ownerContact ?? "",
      message: compose.message,
    });
  };

  const sendMessage = async () => {
    setError(null);
    if (!compose.message.trim() || (!compose.phone && !compose.animalId)) {
      setError(t("Pick an animal and write a message first.", "پہلے جانور منتخب کریں اور پیغام لکھیں۔"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          animalId: compose.animalId ? parseInt(compose.animalId) : undefined,
          phone: compose.phone || undefined,
          message: compose.message,
          type: "custom",
        }),
      });
      if (!res.ok) throw new Error((await res.json()).error || "Failed to save");
      setCompose({ animalId: "", phone: "", message: "" });
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const markSent = async (id: number) => {
    await fetch(`/api/messages/${id}/sent`, { method: "PATCH" });
    setMessages((cur) => cur.map((m) => (m.id === id ? { ...m, status: "sent" } : m)));
  };

  const autoSendMessage = async (id: number) => {
    setError(null);
    const res = await fetch(`/api/messages/${id}/send`, { method: "POST" });
    if (!res.ok) setError((await res.json()).error);
    else await load();
  };

  const drafts = messages.filter((m) => m.status !== "sent").length;

  return (
    <div style={{ padding: "32px 16px", maxWidth: "1280px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", color: "#f1f5f9", marginBottom: "8px" }}>
        {t("Owner Messages", "مالک کے پیغامات")}
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "24px" }}>
        {t(
          "WhatsApp reminders for owners — tap Send on WhatsApp to deliver. Boosters due, upcoming appointments and unpaid balances are drafted automatically.",
          "مالکوں کے لیے واٹس ایپ یاد دہانیاں — بھیجنے کے لیے واٹس ایپ پر بھیجیں دبائیں۔ ویکسین، اپائنٹمنٹ اور بقایا ادائیگیوں کے پیغامات خودکار تیار ہوتے ہیں۔",
        )}
      </p>

      {error && (
        <div style={{ padding: "12px 16px", backgroundColor: "#7f1d1d", borderRadius: "8px", color: "#fecaca", marginBottom: "16px" }}>
          ❌ {error}
        </div>
      )}

      {/* Compose */}
      <div style={{ padding: "24px", backgroundColor: "#1e293b", borderRadius: "8px", marginBottom: "32px" }}>
        <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
          {t("New message", "نیا پیغام")}
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "16px", marginBottom: "16px" }}>
          <div>
            <label style={labelStyle}>{t("Animal:", "جانور:")}</label>
            <select value={compose.animalId} onChange={(e) => pickAnimal(e.target.value)} style={inputStyle}>
              <option value="">{t("Select an animal…", "جانور منتخب کریں…")}</option>
              {animals.map((a) => (
                <option key={a.id} value={a.id}>
                  #{a.id} — {a.name} ({a.species})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label style={labelStyle}>{t("Owner's WhatsApp number:", "مالک کا واٹس ایپ نمبر:")}</label>
            <input
              type="text"
              value={compose.phone}
              onChange={(e) => setCompose({ ...compose, phone: e.target.value })}
              placeholder="Owner phone number"
              style={inputStyle}
            />
          </div>
        </div>
        <div style={{ marginBottom: "16px" }}>
          <label style={labelStyle}>{t("Message (Urdu or English):", "پیغام (اردو یا انگریزی):")}</label>
          <textarea
            value={compose.message}
            onChange={(e) => setCompose({ ...compose, message: e.target.value })}
            rows={3}
            dir="rtl"
            style={{ ...inputStyle, fontFamily: "'Noto Nastaliq Urdu', serif", fontSize: "15px", lineHeight: 1.9 }}
          />
        </div>
        <button onClick={sendMessage} disabled={busy} style={{ ...btn("#25d366"), width: "100%" }}>
          {busy ? "…" : t("Save as draft", "ڈرافٹ محفوظ کریں")}
        </button>
      </div>

      {/* Outbox */}
      <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
        {t("Outbox", "پیغام باکس")} · {drafts} {t("drafts", "ڈرافٹ")}
        {!autoSend && (
          <span style={{ fontSize: "12px", fontWeight: "400", color: "#94a3b8", marginLeft: "12px" }}>
            ({t("one-tap WhatsApp sending", "ایک ٹیپ واٹس ایپ بھیجائیں")})
          </span>
        )}
      </h2>
      <ul style={{ display: "flex", flexDirection: "column", gap: "12px", listStyle: "none", padding: 0 }}>
        {messages.length === 0 ? (
          <li style={{ color: "#94a3b8", padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", textAlign: "center" }}>
            {t("No messages yet.", "ابھی کوئی پیغام نہیں۔")}
          </li>
        ) : (
          messages.map((m) => {
            const meta = typeMeta[m.type] || typeMeta.custom;
            const link = m.whatsappLink || whatsappLink(m.phone, m.message);
            // Script-aware rendering: Urdu script is RTL Nastaliq; Roman Urdu / English are LTR
            const urduScript = m.languageMode !== "ROMAN_URDU" && m.languageMode !== "ENGLISH";
            return (
              <li key={m.id} style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "16px" }}>{meta.emoji}</span>
                    <span style={{ fontSize: "15px", fontWeight: "600", color: "#f1f5f9" }}>{m.ownerName || "—"}</span>
                    <span style={{ fontSize: "12px", color: "#94a3b8" }}>{m.phone}</span>
                    <span
                      style={{
                        fontSize: "11px",
                        fontWeight: "600",
                        padding: "2px 8px",
                        borderRadius: "10px",
                        backgroundColor: m.status === "sent" ? "#0d3a1c" : "#422006",
                        color: m.status === "sent" ? "#4ade80" : "#fbbf24",
                      }}
                    >
                      {m.status === "sent" ? t("SENT", "بھیج دیا") : t("DRAFT", "ڈرافٹ")}
                    </span>
                    {m.languageMode && (
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: "600",
                          padding: "2px 8px",
                          borderRadius: "10px",
                          backgroundColor: "#1d2b45",
                          color: "#93c5fd",
                        }}
                        title={t("Message language mode", "پیغام کی زبان")}
                      >
                        {m.languageMode === "URDU_SCRIPT" ? "اردو" : m.languageMode === "ROMAN_URDU" ? "Roman Urdu" : "English"}
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: "12px", color: "#94a3b8" }}>{meta.label}</span>
                </div>

                <div
                  dir={urduScript ? "rtl" : "ltr"}
                  style={{
                    fontSize: "14px",
                    color: "#cbd5e1",
                    fontFamily: urduScript ? "'Noto Nastaliq Urdu', serif" : "inherit",
                    lineHeight: urduScript ? 1.9 : 1.6,
                    marginBottom: "12px",
                    backgroundColor: "#0f172a",
                    padding: "10px 12px",
                    borderRadius: "6px",
                  }}
                >
                  {m.message}
                </div>

                {m.status !== "sent" && (
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    {link ? (
                      <a href={link} target="_blank" rel="noreferrer" style={{ ...btn("#25d366"), textDecoration: "none", display: "inline-block" }}>
                        {t("📱 Send on WhatsApp", "📱 واٹس ایپ پر بھیجیں")}
                      </a>
                    ) : (
                      <span style={{ fontSize: "12px", color: "#f87171" }}>
                        {t("Phone number not valid for WhatsApp", "واٹس ایپ کے لیے نمبر درست نہیں")}
                      </span>
                    )}
                    <button onClick={() => markSent(m.id)} style={btn("#334155")}>
                      {t("Mark as sent", "بھیج دیا نشان لگائیں")}
                    </button>
                    {autoSend && (
                      <button onClick={() => autoSendMessage(m.id)} style={btn("#2563eb")}>
                        {t("Auto-send", "خودکار بھیجیں")}
                      </button>
                    )}
                  </div>
                )}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
};

export default Messages;
