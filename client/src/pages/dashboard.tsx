import { useState, useEffect } from "react";

interface Notification {
  id: number;
  type: string;
  title: string;
  message?: string | null;
  targetDate?: string;
}

const Dashboard = ({ language }: { language: string }) => {
  const t = (en: string, ur: string) => (language === "en" ? en : ur);
  const [stats, setStats] = useState({
    totalAnimals: 0,
    appointmentsToday: 0,
    overdueVaccinations: 0,
    lowStockCount: 0,
    unpaidBills: 0,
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
          fetch("/api/billings?status=unpaid"),
        ]);

        const animals = await animalsRes.json();
        const inventory = await inventoryRes.json();
        const apts = await aptRes.json();
        const vaccines = await vaxRes.json();
        if (healthRes.ok) setHealth(await healthRes.json());
        const unpaidBills = billsRes.ok ? (await billsRes.json()).length : 0;

        // Calculate: Total Animals
        const totalAnimals = animals.length;

        // Calculate: Appointments Today
        const today = new Date().toISOString().split("T")[0];
        const appointmentsToday = apts.filter((a: any) =>
          a.appointmentDate && a.appointmentDate.startsWith(today)
        ).length;

        // Calculate: Overdue Vaccinations
        const now = new Date();
        const overdueVaccinations = vaccines.filter((v: any) =>
          v.nextDueDate && new Date(v.nextDueDate) < now
        ).length;

        // Calculate: Low Stock Items
        const lowStockCount = inventory.filter((i: any) =>
          i.quantity < (i.lowStockThreshold || 10)
        ).length;

        setStats({ totalAnimals, appointmentsToday, overdueVaccinations, lowStockCount, unpaidBills });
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

  return (
    <div style={{ padding: "32px", maxWidth: "1280px", margin: "0 auto" }}>
      <h1 style={{ fontSize: "30px", fontWeight: "bold", marginBottom: "8px", color: "#f1f5f9" }}>
        Veterinary Dashboard
      </h1>
      <p style={{ color: "#cbd5e1", marginBottom: "32px" }}>
        {t("Real-time operational overview", "وقت کا حقیقی جائزہ")}.
      </p>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "16px", marginBottom: "32px" }}>
        <div style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155", boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.3)" }}>
          <p style={{ fontSize: "14px", color: "#cbd5e1" }}>{t("Total Animals", "کل جانورات")}</p>
          <p style={{ fontSize: "24px", fontWeight: "bold", color: "#f1f5f9" }}>{stats.totalAnimals}</p>
        </div>
        <div style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155", boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.3)" }}>
          <p style={{ fontSize: "14px", color: "#cbd5e1" }}>{t("Appointments Today", "آج کی ملاقاتیں")}</p>
          <p style={{ fontSize: "24px", fontWeight: "bold", color: "#f1f5f9" }}>{stats.appointmentsToday}</p>
        </div>
        <div style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155", boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.3)" }}>
          <p style={{ fontSize: "14px", color: "#cbd5e1" }}>{t("Overdue Vaccinations", "اگرا وقت پر ویکسین")}</p>
          <p style={{ fontSize: "24px", fontWeight: "bold", color: "#f1f5f9" }}>{stats.overdueVaccinations}</p>
        </div>
        <div style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155", boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.3)" }}>
          <p style={{ fontSize: "14px", color: "#cbd5e1" }}>{t("Low Stock Items", "کم اسٹاک اشیاء")}</p>
          <p style={{ fontSize: "24px", fontWeight: "bold", color: "#f1f5f9" }}>{stats.lowStockCount}</p>
        </div>
        <div style={{ padding: "16px", backgroundColor: "#1e293b", borderRadius: "8px", border: "1px solid #334155", boxShadow: "0 1px 2px 0 rgb(0 0 0 / 0.3)" }}>
          <p style={{ fontSize: "14px", color: "#cbd5e1" }}>{t("Unpaid Bills", "ادائیگی باقی بل")}</p>
          <p style={{ fontSize: "24px", fontWeight: "bold", color: stats.unpaidBills > 0 ? "#fbbf24" : "#f1f5f9" }}>{stats.unpaidBills}</p>
        </div>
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
