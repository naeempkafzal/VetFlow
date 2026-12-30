import { useState, useEffect, useMemo } from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type Animal, type VisitRecord } from "@shared/schema";
import { formatPKR } from "@/lib/whatsapp";
import {
  TrendingDown,
  Heart,
  Shield,
  Calculator,
  AlertCircle,
  BookOpen,
  Download,
} from "lucide-react";

interface MonthRow {
  month: string;
  bills: number;
  billed: number;
  collected: number;
  outstanding: number;
}

interface MonthlyResponse {
  months: MonthRow[];
  totals: { bills: number; billed: number; collected: number; outstanding: number };
}

interface AmrFlag {
  animalId: number;
  animalName: string;
  count: number;
  windowDays: number;
}

export default function Analytics({ language = "en" }: { language?: string }) {
  const t = (en: string, ur: string) => language === "en" ? en : ur;
  const [selectedSpecies, setSelectedSpecies] = useState<string>("all");
  const [monthsWindow, setMonthsWindow] = useState<string>("12");
  const [animals, setAnimals] = useState<Animal[]>([]);
  const [visitRecords, setVisitRecords] = useState<VisitRecord[]>([]);
  const [monthly, setMonthly] = useState<MonthlyResponse | null>(null);
  const [amrFlags, setAmrFlags] = useState<AmrFlag[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMonthly = (window: string) => {
    fetch(`/api/analytics/monthly?months=${window}`)
      .then((res) => res.json())
      .then(setMonthly)
      .catch((err) => console.error("Monthly analytics fetch error:", err));
  };

  useEffect(() => {
    setLoading(true);
    Promise.all([
      fetch("/api/animals").then((res) => res.json()),
      fetch("/api/visit-records").then((res) => res.json()),
      fetch("/api/analytics/monthly?months=12").then((res) => res.json()),
      fetch("/api/records/amr-flags").then((res) => res.json()),
    ])
      .then(([animalsData, visitsData, monthlyData, amrData]: any[]) => {
        setAnimals(animalsData);
        setVisitRecords(visitsData);
        setMonthly(monthlyData);
        setAmrFlags(Array.isArray(amrData) ? amrData : []);
        setLoading(false);
      })
      .catch((err) => {
        console.error("Analytics fetch error:", err);
        setLoading(false);
      });
  }, []);

  const changeWindow = (value: string) => {
    setMonthsWindow(value);
    loadMonthly(value);
  };

  /**
   * Productivity-based disease loss estimate — EXPLICIT FORMULA:
   *   baseline milk = 15 L/day (cow) or 12 L/day (buffalo)
   *   loss per illness visit = 0.8 L/day of that baseline
   *   current = max(0, baseline − 0.8 × recorded visits)
   *   financialLoss = (baseline − current) L × PKR 120/L
   * This is a heuristic for discussion with the farmer, NOT a ledger figure.
   */
  const productivityMetrics = useMemo(() => {
    if (!animals.length) return [];
    return animals
      .filter((a) => a.species === "cow" || a.species === "buffalo")
      .map((animal) => {
        const animalVisits = visitRecords.filter((v) => v.animalId === animal.id);
        const baseline = animal.species === "cow" ? 15 : 12;
        const illnessImpact = animalVisits.length * 0.8;
        const current = Math.max(0, baseline - illnessImpact);
        const lossPercent = baseline > 0 ? ((baseline - current) / baseline) * 100 : 0;

        return {
          id: animal.id,
          name: animal.name,
          species: animal.species,
          current,
          lossPercent,
          financialLoss: (baseline - current) * 120,
        };
      })
      .filter((m) => selectedSpecies === "all" || m.species === selectedSpecies);
  }, [animals, visitRecords, selectedSpecies]);

  const totalFinancialLoss = productivityMetrics.reduce((sum, m) => sum + m.financialLoss, 0);

  // --- CSV export of the monthly ledger (P2 exit criterion) ---
  const exportCsv = () => {
    if (!monthly) return;
    const header = "Month,Bills,Billed (PKR),Collected (PKR),Outstanding (PKR)";
    const rows = monthly.months.map(
      (r) => `${r.month},${r.bills},${r.billed.toFixed(2)},${r.collected.toFixed(2)},${r.outstanding.toFixed(2)}`,
    );
    rows.push(
      `TOTAL,${monthly.totals.bills},${monthly.totals.billed.toFixed(2)},${monthly.totals.collected.toFixed(2)},${monthly.totals.outstanding.toFixed(2)}`,
    );
    const csv = [header, ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vetflow-monthly-${monthly.months[0]?.month ?? "export"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <div className="p-8 text-slate-400">Loading Analytics...</div>;

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-8 min-h-screen bg-[#0f172a]">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-100">
            {t("Practice Analytics", "پریکٹس تجزیات")}
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {t("Monthly ledger export and disease-loss estimates with documented formulas.", "ماہانہ کھاتہ ایکسپورٹ اور دستاویزی فارمولوں کے ساتھ بیماری کے نقصان کے تخمینے۔")}
          </p>
        </div>
        <div className="flex gap-3">
          <Select value={monthsWindow} onValueChange={changeWindow}>
            <SelectTrigger className="w-full md:w-48 bg-slate-900 border-slate-700 text-slate-200">
              <SelectValue placeholder="Period" />
            </SelectTrigger>
            <SelectContent className="bg-slate-900 border-slate-700 text-white">
              <SelectItem value="6">{t("Last 6 months", "گزشتہ 6 ماہ")}</SelectItem>
              <SelectItem value="12">{t("Last 12 months", "گزشتہ 12 ماہ")}</SelectItem>
              <SelectItem value="24">{t("Last 24 months", "گزشتہ 24 ماہ")}</SelectItem>
              <SelectItem value="60">{t("All time (60m)", "تمام عرصہ (60m)")}</SelectItem>
            </SelectContent>
          </Select>
          <Select value={selectedSpecies} onValueChange={setSelectedSpecies}>
            <SelectTrigger className="w-full md:w-40 bg-slate-900 border-slate-700 text-slate-200">
              <SelectValue placeholder="Species" />
            </SelectTrigger>
            <SelectContent className="bg-slate-900 border-slate-700 text-white">
              <SelectItem value="all">All Species</SelectItem>
              <SelectItem value="cow">Cows</SelectItem>
              <SelectItem value="buffalo">Buffalo</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* KPI row */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="pt-6 flex justify-between items-center">
            <div>
              <p className="text-sm text-slate-400">{t("Billed (period)", "بل شدہ (عرصہ)")}</p>
              <p className="text-2xl font-bold text-slate-100">{formatPKR(monthly?.totals.billed ?? 0)}</p>
            </div>
            <Calculator className="text-blue-400 h-8 w-8" />
          </CardContent>
        </Card>
        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="pt-6 flex justify-between items-center">
            <div>
              <p className="text-sm text-slate-400">{t("Collected", "وصول شدہ")}</p>
              <p className="text-2xl font-bold text-emerald-500">{formatPKR(monthly?.totals.collected ?? 0)}</p>
            </div>
            <Heart className="text-emerald-500 h-8 w-8" />
          </CardContent>
        </Card>
        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="pt-6 flex justify-between items-center">
            <div>
              <p className="text-sm text-slate-400">{t("Outstanding", "باقی")}</p>
              <p className="text-2xl font-bold text-amber-500">{formatPKR(monthly?.totals.outstanding ?? 0)}</p>
            </div>
            <Shield className="text-amber-500 h-8 w-8" />
          </CardContent>
        </Card>
        <Card className="bg-slate-900 border-slate-800">
          <CardContent className="pt-6 flex justify-between items-center">
            <div>
              <p className="text-sm text-slate-400">{t("Est. disease losses", "بیماری کے تخمینی نقصانات")}</p>
              <p className="text-2xl font-bold text-red-500">{formatPKR(totalFinancialLoss)}</p>
            </div>
            <TrendingDown className="text-red-500 h-8 w-8" />
          </CardContent>
        </Card>
      </div>

      {/* How the numbers are calculated — explicit, documented definitions */}
      <Card className="bg-slate-900 border-slate-800">
        <CardHeader>
          <CardTitle className="text-slate-100 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-blue-400" />
            {t("How these numbers are calculated", "یہ اعداد کیسے حساب ہوتے ہیں")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm text-slate-300 list-disc pl-5">
            <li>
              <strong className="text-slate-100">{t("Billed", "بل شدہ")}</strong> = {t("sum of totalAmount of all non-voided bills created in the month", "اس ماہ میں بنے غیر منسوخ بلوں کی کل رقم کا مجموعہ")}
            </li>
            <li>
              <strong className="text-slate-100">{t("Collected", "وصول شدہ")}</strong> = {t("sum of amountPaid recorded against those bills", "انہی بلوں پر درج ادائیگیوں کا مجموعہ")}
            </li>
            <li>
              <strong className="text-slate-100">{t("Outstanding", "باقی")}</strong> = {t("sum of (total − paid) of those bills, never below 0", "ان بلوں کے (کل − ادا) کا مجموعہ، کبھی صفر سے کم نہیں")}
            </li>
            <li>
              <strong className="text-slate-100">{t("Disease-related losses (estimate)", "بیماری سے متعلق نقصان (تخمینہ)")}</strong> ={" "}
              {t(
                "for each cow/buffalo: baseline milk 15 L/day (cow) or 12 L/day (buffalo), minus 0.8 L per recorded illness visit, valued at PKR 120/L. A discussion aid for the farmer — not a ledger figure.",
                "ہر گائے/بھینس کے لیے: بنیادی دودھ 15 لیٹر/دن (گائے) یا 12 لیٹر/دن (بھینس)، ہر بیماری وزٹ پر 0.8 لیٹر کمی، 120 روپے فی لیٹر۔ کسان کے ساتھ مشورے کے لیے — کھاتے کا عدد نہیں۔",
              )}
            </li>
          </ul>
        </CardContent>
      </Card>

      {/* Monthly ledger table + CSV export */}
      <Card className="bg-slate-900 border-slate-800">
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-slate-100 flex items-center gap-2">
            <Calculator className="h-5 w-5 text-blue-400" />
            {t("Monthly ledger", "ماہانہ کھاتہ")}
          </CardTitle>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-sm font-medium transition-colors"
          >
            <Download className="h-4 w-4" />
            {t("Export CSV", "CSV ڈاؤن لوڈ کریں")}
          </button>
        </CardHeader>
        <CardContent>
          {!monthly || monthly.months.length === 0 ? (
            <p className="text-slate-400 text-sm py-4">
              {t("No bills recorded yet — the ledger fills as you bill.", "ابھی کوئی بل نہیں — کھاتہ بل بننے پر بھرتا ہے۔")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-700 text-slate-400">
                    <th className="text-left py-2 px-2">{t("Month", "ماہ")}</th>
                    <th className="text-right py-2 px-2">{t("Bills", "بل")}</th>
                    <th className="text-right py-2 px-2">{t("Billed", "بل شدہ")}</th>
                    <th className="text-right py-2 px-2">{t("Collected", "وصول شدہ")}</th>
                    <th className="text-right py-2 px-2">{t("Outstanding", "باقی")}</th>
                  </tr>
                </thead>
                <tbody>
                  {monthly.months.map((r) => (
                    <tr key={r.month} className="border-b border-slate-800">
                      <td className="py-2 px-2 text-slate-200">{r.month}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{r.bills}</td>
                      <td className="py-2 px-2 text-right text-slate-300">{formatPKR(r.billed)}</td>
                      <td className="py-2 px-2 text-right text-emerald-500">{formatPKR(r.collected)}</td>
                      <td className="py-2 px-2 text-right text-amber-500">{r.outstanding > 0 ? formatPKR(r.outstanding) : "—"}</td>
                    </tr>
                  ))}
                  <tr className="font-bold">
                    <td className="py-2 px-2 text-slate-100">{t("TOTAL", "کل")}</td>
                    <td className="py-2 px-2 text-right text-slate-100">{monthly.totals.bills}</td>
                    <td className="py-2 px-2 text-right text-slate-100">{formatPKR(monthly.totals.billed)}</td>
                    <td className="py-2 px-2 text-right text-emerald-500">{formatPKR(monthly.totals.collected)}</td>
                    <td className="py-2 px-2 text-right text-amber-500">{formatPKR(monthly.totals.outstanding)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Card className="bg-slate-900 border-slate-800">
          <CardHeader>
            <CardTitle className="text-slate-100 flex items-center gap-2">
              <Calculator className="h-5 w-5 text-blue-400" />
              {t("Productivity Analysis", "پیداواری تجزیہ")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {productivityMetrics.length === 0 ? (
              <p className="text-slate-400 text-sm">{t("No cattle/buffalo records yet.", "ابھی کوئی گائے/بھینس ریکارڈ نہیں۔")}</p>
            ) : (
              productivityMetrics.map((m) => (
                <div key={m.id} className="p-4 bg-slate-800/50 rounded-lg flex justify-between border border-slate-700">
                  <span className="text-slate-200">{m.name}</span>
                  <Badge className="bg-red-500/20 text-red-500 border-red-500/50">-{m.lossPercent.toFixed(0)}%</Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card className="bg-slate-900 border-slate-800">
          <CardHeader>
            <CardTitle className="text-slate-100 flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-orange-400" />
              {t("AMR Watchlist (repeat antibiotics)", "AMR نگرانی (بار بار اینٹی بائیوٹک)")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {amrFlags.length === 0 ? (
              <p className="text-slate-400 text-sm">
                {t("No repeat-antibiotic flags in the configured window. ✅", "متعینہ عرصے میں کوئی بار بار اینٹی بائیوٹک فلیگ نہیں۔ ✅")}
              </p>
            ) : (
              amrFlags.map((r) => (
                <div key={r.animalId} className="p-4 bg-slate-800/50 rounded-lg flex justify-between items-center border border-slate-700">
                  <div>
                    <span className="text-slate-200">{r.animalName}</span>
                    <div className="text-xs text-slate-500">
                      {t(`${r.count} antibiotic visits within ${r.windowDays} days`, `${r.windowDays} دن میں ${r.count} اینٹی بائیوٹک وزٹس`)}
                    </div>
                  </div>
                  <Badge className="bg-orange-500/20 text-orange-400 border-orange-500/50">
                    ⚠️ {t("Review before prescribing", "تجویز سے پہلے جائزہ")}
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
