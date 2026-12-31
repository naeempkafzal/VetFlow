import { useEffect, useState } from "react";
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
  const [currentPage, setCurrentPage] = useState(window.location.pathname);
  const [language, setLanguage] = useState<"en" | "ur">("en");
  const [menuOpen, setMenuOpen] = useState(false);
  const [pageFilter, setPageFilter] = useState<PageFilter>({});
  const [apptPrefill, setApptPrefill] = useState<AppointmentPrefill | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authMode, setAuthMode] = useState<"required" | "optional" | "token">("required");
  const [operatorLabel, setOperatorLabel] = useState("");
  const [authToken, setAuthToken] = useState("");
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/session")
      .then((response) => response.json())
      .then((data) => {
        if (!active) return;
        if (["required", "optional", "token"].includes(data.mode)) setAuthMode(data.mode);
        setAuthenticated(data.authenticated === true);
        if (data.operator) setOperatorLabel(`${data.operator.displayName} · ${data.operator.role}`);
      })
      .catch(() => { if (active) setAuthError("Unable to reach the VetFlow server."); })
      .finally(() => { if (active) setAuthChecked(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const syncPath = () => { setCurrentPage(window.location.pathname); setPageFilter({}); };
    window.addEventListener("popstate", syncPath);
    return () => window.removeEventListener("popstate", syncPath);
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === "ur" ? "ur" : "en";
    document.documentElement.dir = language === "ur" ? "rtl" : "ltr";
  }, [language]);

  const isRTL = language === "ur";

  /** Navigate (optionally with a filter scope for dashboard drill-downs). */
  const navigate = (page: string, filter: PageFilter = {}) => {
    if (window.location.pathname !== page) window.history.pushState({}, "", page);
    setCurrentPage(page);
    setPageFilter(filter);
    setMenuOpen(false);
  };

  /** From the Records page: jump to Appointments with a prefilled follow-up. */
  const bookFollowUp = (prefill: AppointmentPrefill) => {
    setApptPrefill(prefill);
    navigate("/appointments");
  };

  if (!authChecked) {
    return <main role="status" style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#0f172a", color: "#f1f5f9" }}>Loading VetFlow…</main>;
  }

  if (!authenticated) {
    return (
      <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 16, background: "#0f172a", color: "#f1f5f9" }}>
        <form onSubmit={async (event) => {
          event.preventDefault();
          setAuthError("");
          try {
            const credentials = authMode === "token" ? { token: authToken } : { username: authUsername, password: authPassword };
            const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials) });
            if (!response.ok) throw new Error((await response.json()).error || "Sign-in failed.");
            const data = await response.json();
            setAuthenticated(true);
            setAuthToken("");
            setAuthPassword("");
            if (data.operator) setOperatorLabel(`${data.operator.displayName} · ${data.operator.role}`);
          } catch (error) {
            setAuthError(error instanceof Error ? error.message : "Sign-in failed.");
          }
        }} style={{ width: "min(100%, 380px)", padding: 24, background: "#1e293b", borderRadius: 12 }}>
          <h1 style={{ marginTop: 0 }}>VetFlow sign in</h1>
          {authMode === "token" ? <>
            <label htmlFor="access-token">Shared access token</label>
            <input id="access-token" type="password" autoComplete="current-password" value={authToken} onChange={(event) => setAuthToken(event.target.value)} required style={{ display: "block", boxSizing: "border-box", width: "100%", margin: "8px 0 16px", padding: 10 }} />
          </> : <>
            <label htmlFor="operator-username">Username</label>
            <input id="operator-username" type="text" autoComplete="username" value={authUsername} onChange={(event) => setAuthUsername(event.target.value)} required style={{ display: "block", boxSizing: "border-box", width: "100%", margin: "8px 0 16px", padding: 10 }} />
            <label htmlFor="operator-password">Password</label>
            <input id="operator-password" type="password" autoComplete="current-password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required style={{ display: "block", boxSizing: "border-box", width: "100%", margin: "8px 0 16px", padding: 10 }} />
          </>}
          {authError && <p role="alert" style={{ color: "#fca5a5" }}>{authError}</p>}
          <button type="submit" style={{ width: "100%", padding: 10 }}>Sign in</button>
          {authMode === "optional" && <button type="button" onClick={() => { setAuthError(""); setAuthenticated(true); }} style={{ width: "100%", padding: 10, marginTop: 10 }}>Continue without signing in</button>}
        </form>
      </main>
    );
  }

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
          <button type="button" aria-label="VetFlow home" style={{ display: "flex", alignItems: "center", gap: "12px", cursor: "pointer", flexShrink: 0, background: "transparent", border: 0 }} onClick={() => navigate("/")}>
            <div style={{ backgroundColor: "#2563eb", padding: "8px", borderRadius: "8px" }}>🏥</div>
            <div>
              <h1 style={{ fontSize: "18px", fontWeight: "bold", color: "#f1f5f9", margin: 0 }}>VetFlow</h1>
            </div>
          </button>

          {/* Desktop navigation */}
          <div className="nav-desktop" style={{ display: "flex", gap: "4px", flexWrap: "wrap", justifyContent: "center", flex: 1 }}>
            {pages.map((p) => (
              <button
                key={p.path}
                onClick={() => navigate(p.path)}
                aria-current={currentPage === p.path ? "page" : undefined}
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
            {operatorLabel && <span aria-label="Signed-in operator" style={{ color: "#cbd5e1", fontSize: 12 }}>{operatorLabel}</span>}
            <button type="button" onClick={async () => {
              setAuthError("");
              try {
                const response = await fetch("/api/auth/logout", { method: "POST" });
                if (!response.ok) throw new Error("Unable to end the server session. Try again.");
                setAuthenticated(false);
                setOperatorLabel("");
              } catch (error) {
                setAuthError(error instanceof Error ? error.message : "Unable to sign out.");
              }
            }} style={{ padding: "6px 10px", borderRadius: "6px", backgroundColor: "#334155", color: "#fff", border: "1px solid #475569", cursor: "pointer" }}>Sign out</button>

            {/* Mobile hamburger */}
            <button
              className="nav-mobile-toggle"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
              aria-controls="vetflow-mobile-menu"
              style={{ display: "none", padding: "6px 10px", borderRadius: "6px", backgroundColor: menuOpen ? "#2563eb" : "#334155", border: "1px solid #475569", cursor: "pointer", fontSize: "16px", lineHeight: 1 }}
            >
              ☰
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {menuOpen && (
          <div id="vetflow-mobile-menu" className="nav-mobile-menu" style={{ maxWidth: "1280px", margin: "0 auto", padding: "8px 16px 16px", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: "6px" }}>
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

      {authError && <p role="alert" style={{ margin: 0, padding: "10px 16px", background: "#7f1d1d", color: "#fee2e2", textAlign: "center" }}>{authError}</p>}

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
