import { useState } from "react";
import Dashboard from "./pages/dashboard";
import Records from "./pages/records";
import Vaccinations from "./pages/vaccinations";
import Inventory from "./pages/inventory";
import Appointments from "./pages/appointments";
import Billing from "./pages/Billing";
import Messages from "./pages/Messages";
import Outbreaks from "./pages/outbreaks";
import Analytics from "./pages/analytics";
import NotFound from "./pages/not-found";
import AMRAssessment from "./pages/amrassessment";
import FarmCalculator from "./pages/FarmCalculator";
import PetWelfare from "./pages/petwelfare";
import SymptomChecker from "./pages/symptom-checker";

const pages = [
  { name: "Dashboard", path: "/", nameUr: "ڈیش بورڈ" },
  { name: "Records", path: "/records", nameUr: "ریکارڈز" },
  { name: "Vaccinations", path: "/vaccinations", nameUr: "ویکسین" },
  { name: "Inventory", path: "/inventory", nameUr: "اسٹاک" },
  { name: "Appointments", path: "/appointments", nameUr: "اپائنٹمنٹس" },
  { name: "Billing", path: "/billing", nameUr: "بلنگ" },
  { name: "Messages", path: "/messages", nameUr: "پیغامات" },
  { name: "Outbreaks", path: "/outbreaks", nameUr: "پھیلاؤ" },
  { name: "Analytics", path: "/analytics", nameUr: "تجزیہ" },
  { name: "AMR Assessment", path: "/amr", nameUr: "AMR تشخیص" },
  { name: "Farm Calculator", path: "/calculator", nameUr: "فارم کیلکولیٹر" },
  { name: "Pet Welfare", path: "/welfare", nameUr: "پالتو فلاح و بہبود" },
  { name: "Symptom Checker", path: "/symptoms", nameUr: "علامات چیکر" },
];

/** Filter params a page receives when drilled down from the dashboard. */
export interface PageFilter {
  scope?: string; // e.g. 'today' | 'overdue' | 'low' | 'unpaid'
  [key: string]: string | undefined;
}

/** Appointment prefill passed when spawning a follow-up from a visit. */
export interface AppointmentPrefill {
  animalId?: number | null;
  ownerName?: string | null;
  reason?: string | null;
}

const App = () => {
  const [currentPage, setCurrentPage] = useState("/");
  const [language, setLanguage] = useState<"en" | "ur">("en");
  const [menuOpen, setMenuOpen] = useState(false);
  const [pageFilter, setPageFilter] = useState<PageFilter>({});
  const [apptPrefill, setApptPrefill] = useState<AppointmentPrefill | null>(null);

  const isRTL = language === "ur";

  /** Navigate (optionally with a filter scope for dashboard drill-downs). */
  const navigate = (page: string, filter: PageFilter = {}) => {
    setCurrentPage(page);
    setPageFilter(filter);
    setMenuOpen(false);
  };

  /** From the Records page: jump to Appointments with a prefilled follow-up. */
  const bookFollowUp = (prefill: AppointmentPrefill) => {
    setApptPrefill(prefill);
    navigate("/appointments");
  };

  return (
    <div style={{
      minHeight: "100vh",
      display: "flex",
      flexDirection: "column",
      backgroundColor: "#0f172a",
      direction: isRTL ? "rtl" : "ltr",
      fontFamily: isRTL ? "'Noto Nastaliq Urdu', serif" : "inherit"
    }}>
      <nav style={{ backgroundColor: "#1e293b", borderBottom: "1px solid #334155" }}>
        <div style={{ maxWidth: "1280px", margin: "0 auto", padding: "0 16px", display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: "64px", gap: "16px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px", cursor: "pointer", flexShrink: 0 }} onClick={() => navigate("/")}>
            <div style={{ backgroundColor: "#2563eb", padding: "8px", borderRadius: "8px" }}>🏥</div>
            <div>
              <h1 style={{ fontSize: "18px", fontWeight: "bold", color: "#f1f5f9", margin: 0 }}>VetFlow</h1>
            </div>
          </div>

          {/* Desktop navigation */}
          <div className="nav-desktop" style={{ display: "flex", gap: "4px", flexWrap: "wrap", justifyContent: "center", flex: 1 }}>
            {pages.map((p) => (
              <button
                key={p.path}
                onClick={() => navigate(p.path)}
                style={{
                  padding: "6px 12px",
                  borderRadius: "6px",
                  fontSize: "13px",
                  border: "none",
                  cursor: "pointer",
                  backgroundColor: currentPage === p.path ? "#2563eb" : "transparent",
                  color: currentPage === p.path ? "#fff" : "#cbd5e1",
                }}
              >
                {language === "en" ? p.name : p.nameUr}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            <button
              onClick={() => setLanguage(language === "en" ? "ur" : "en")}
              style={{ padding: "6px 12px", borderRadius: "6px", backgroundColor: "#334155", color: "#fff", border: "1px solid #475569", cursor: "pointer" }}
            >
              {language === "en" ? "اردو" : "EN"}
            </button>

            {/* Mobile hamburger */}
            <button
              className="nav-mobile-toggle"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Toggle navigation menu"
              style={{ display: "none", padding: "6px 10px", borderRadius: "6px", backgroundColor: menuOpen ? "#2563eb" : "#334155", border: "1px solid #475569", cursor: "pointer", fontSize: "16px", lineHeight: 1 }}
            >
              ☰
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {menuOpen && (
          <div className="nav-mobile-menu" style={{ maxWidth: "1280px", margin: "0 auto", padding: "8px 16px 16px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "6px" }}>
            {pages.map((p) => (
              <button
                key={p.path}
                onClick={() => navigate(p.path)}
                style={{
                  padding: "10px 12px",
                  borderRadius: "6px",
                  fontSize: "14px",
                  border: "none",
                  textAlign: isRTL ? "right" : "left",
                  cursor: "pointer",
                  backgroundColor: currentPage === p.path ? "#2563eb" : "#0f172a",
                  color: currentPage === p.path ? "#fff" : "#cbd5e1",
                }}
              >
                {language === "en" ? p.name : p.nameUr}
              </button>
            ))}
          </div>
        )}
      </nav>

      <main style={{ flex: 1, backgroundColor: "#0f172a" }}>
        {currentPage === "/" && <Dashboard language={language} onNavigate={navigate} />}
        {currentPage === "/records" && <Records language={language} onBookFollowUp={bookFollowUp} />}
        {currentPage === "/vaccinations" && <Vaccinations language={language} filter={pageFilter} onNavigate={navigate} />}
        {currentPage === "/inventory" && <Inventory language={language} filter={pageFilter} onNavigate={navigate} />}
        {currentPage === "/appointments" && (
          <Appointments
            language={language}
            filter={pageFilter}
            onNavigate={navigate}
            prefill={apptPrefill}
            onPrefillConsumed={() => setApptPrefill(null)}
          />
        )}
        {currentPage === "/billing" && <Billing language={language} filter={pageFilter} onNavigate={navigate} />}
        {currentPage === "/messages" && <Messages language={language} />}
        {currentPage === "/outbreaks" && <Outbreaks language={language} />}
        {currentPage === "/analytics" && <Analytics language={language} />}
        {currentPage === "/amr" && <AMRAssessment language={language} />}
        {currentPage === "/calculator" && <FarmCalculator language={language} />}
        {currentPage === "/welfare" && <PetWelfare language={language} />}
        {currentPage === "/symptoms" && <SymptomChecker language={language} />}
        {!pages.find(p => p.path === currentPage) && <NotFound language={language} />}
      </main>
    </div>
  );
};

export default App;
