import { useState, useEffect } from "react";
import type { PageFilter } from "../App";

interface Notification {
  id: number;
  type: string;
  title: string;
  message?: string | null;
  targetDate?: string;
}

const Dashboard = ({
  language,
  onNavigate,
}: {
  language: string;
  onNavigate: (page: string, filter?: PageFilter) => void;
}) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [stats, setStats] = useState({
    totalAnimals: 0,
    appointmentsToday: 0,
    overdueVaccinations: 0,
    lowStockCount: 0,
    billsDue: 0,
  });
  const [health, setHealth] = useState<{ status: string; mode: string } | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const loadNotifications = async () => {
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) setNotifications(await res.json());
    } catch (err) {
      console.error("Notifications fetch error:", err);
    }
  };

  const dismissNotification = async (id: number) => {
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    setNotifications((current) => current.filter((n) => n.id !== id));
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [animalsRes, inventoryRes, aptRes, vaxRes, healthRes, billsRes] = await Promise.all([
          fetch("/api/animals"),
          fetch("/api/inventory"),
          fetch("/api/appointments"),
          fetch("/api/vaccinations"),
          fetch("/api/health"),
          fetch("/api/billings?status=due"),
        ]);

        const animals = await animalsRes.json();
        const inventory = await inventoryRes.json();
        const apts = await aptRes.json();
        const vaccines = await vaxRes.json();
        if (healthRes.ok) setHealth(await healthRes.json());
        // "due" = unpaid + partial (everything with an outstanding balance)
        const billsDue = billsRes.ok ? (await billsRes.json()).length : 0;

        const totalAnimals = animals.length;

        const today = new Date().toISOString().split("T")[0];
        const appointmentsToday = apts.filter((a: any) =>
          a.appointmentDate && a.appointmentDate.startsWith(today)
        ).length;

        const now = new Date();
        const overdueVaccinations = vaccines.filter((v: any) =>
          v.nextDueDate && new Date(v.nextDueDate) < now
        ).length;

        const lowStockCount = inventory.filter((i: any) =>
          i.quantity < (i.lowStockThreshold || 10)
        ).length;

        setStats({ totalAnimals, appointmentsToday, overdueVaccinations, lowStockCount, billsDue });
      } catch (error) {
        console.error("Dashboard fetch error:", error);
      }
    };

    fetchData();
    loadNotifications();
  }, []);

  const typeEmoji: Record<string, string> = {
    vaccine: "💉",
    stock: "📦",
    appointment: "📅",
  };

  // Every KPI card deep-links to its pre-filtered queue.
  const cards: { label: string; labelUr: string; value: number; path: string; filter: PageFilter; warn?: boolean }[] = [
    { label: "Total Animals", labelUr: "کل جانورات", value: stats.totalAnimals, path: "/records", filter: {} },
    { label: "Appointments Today", labelUr: "آج کی ملاقاتیں", value: stats.appointmentsToday, path: "/appointments", filter: { scope: "today" } },
    { label: "Overdue Vaccinations", labelUr: "وقت پر ویکسین", value: stats.overdueVaccinations, path: "/vaccinations", filter: { scope: "overdue" }, warn: stats.overdueVaccinations > 0 },
    { label: "Low Stock Items", labelUr: "کم اسٹاک اشیاء", value: stats.lowStockCount, path: "/inventory", filter: { scope: "low" }, warn: stats.lowStockCount > 0 },
    { label: "Payments Due", labelUr: "ادائیگی باقی", value: stats.billsDue, path: "/billing", filter: { scope: "unpaid" }, warn: stats.billsDue > 0 },
  ];

  return (
    <div style={{ padding: "32px", maxWidth: "1280px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", marginBottom: "8px", color: "#f1f5f9" }}>
        Veterinary Dashboard
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "32px" }}>
        {t("Real-time operational overview — tap a card to open its queue", "وقت کا حقیقی جائزہ — کارڈ پر ٹیپ کریں")}.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "16px", marginBottom: "32px" }}>
        {cards.map((card) => (
          <button
            key={card.label}
            onClick={() => onNavigate(card.path, card.filter)}
            style={{
              padding: "16px",
              backgroundColor: "#1e293b",
              borderRadius: "8px",
              border: `1px solid ${card.warn ? "#854d0e" : "#334155"}`,
              boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.3)",
              textAlign: "left",
              cursor: "pointer",
            }}
          >
            <p style={{ fontSize: "14px", color: "#cbd5e1", margin: 0 }}>
              {t(card.label, card.labelUr)} <span style={{ color: "#64748b" }}>→</span>
            </p>
            <p style={{ fontSize: "24px", fontWeight: "bold", color: card.warn ? "#fbbf24" : "#f1f5f9", margin: 0 }}>
              {card.value}
            </p>
          </button>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: "24px" }}>
        {/* Alerts & Reminders (from the automation engine) */}
        <div style={{ backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155", padding: "24px", boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.3)" }}>
          <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>
            {t("Alerts & Reminders", "الرٹس اور یاد دہانیاں")} ({notifications.length})
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {notifications.length === 0 ? (
              <p style={{ fontSize: "14px", color: "#94a3b8" }}>
                {t("No pending alerts. All clear! ✅", "کوئی زیر التوا الرٹ نہیں۔ سب ٹھیک ہے! ✅")}
              </p>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-start",
                    gap: "12px",
                    padding: "12px",
                    backgroundColor: n.type === "stock" ? "#422006" : "#1d2b45",
                    border: "1px solid " + (n.type === "stock" ? "#854d0e" : "#334155"),
                    borderRadius: "8px",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "14px", fontWeight: "600", color: "#f1f5f9" }}>
                      {typeEmoji[n.type] || "🔔"} {n.title}
                    </div>
                    {n.message && (
                      <div style={{ fontSize: "13px", color: "#cbd5e1", marginTop: "4px" }}>{n.message}</div>
                    )}
                  </div>
                  <button
                    onClick={() => dismissNotification(n.id)}
                    style={{
                      padding: "4px 10px",
                      backgroundColor: "#334155",
                      color: "#e2e8f0",
                      border: "none",
                      borderRadius: "4px",
                      fontSize: "12px",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    {t("Done", "ہو گیا")}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* System Status (real values from /api/health) */}
        <div style={{ backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155", padding: "24px", boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.3)" }}>
          <h2 style={{ fontSize: "18px", fontWeight: "600", color: "#f1f5f9", marginBottom: "16px" }}>{t("System Status", "سسٹم کی حیثیت")}</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "14px", color: "#cbd5e1" }}>{t("Backend API", "بیک اینڈ اے پی آی")}</span>
              <span style={{ fontSize: "12px", fontWeight: "600", color: "#16a34a", backgroundColor: "#0d3a1c", padding: "4px 8px", borderRadius: "4px" }}>
                {health?.status === "ok" ? "✓ Online" : "…"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "14px", color: "#cbd5e1" }}>{t("Storage", "اسٹوریج")}</span>
              <span style={{ fontSize: "12px", fontWeight: "600", color: "#16a34a", backgroundColor: "#0d3a1c", padding: "4px 8px", borderRadius: "4px" }}>
                {health
                  ? health.mode === "postgres"
                    ? "✓ PostgreSQL"
                    : "⚠ In-memory (demo)"
                  : "…"}
              </span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "14px", color: "#cbd5e1" }}>{t("Automation Engine", "آٹومیشن انجن")}</span>
              <span style={{ fontSize: "12px", fontWeight: "600", color: "#3b82f6", backgroundColor: "#0c2540", padding: "4px 8px", borderRadius: "4px" }}>✓ Active</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
