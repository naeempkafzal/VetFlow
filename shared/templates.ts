/**
 * Owner message templates, parameterized by (event_type, language_mode).
 *
 * Every language mode is authored as a complete, self-consistent script —
 * Urdu-script messages are entirely Urdu script, Roman-Urdu messages are
 * entirely Roman Urdu, English messages entirely English. Parameters are
 * interpolated inside the same script so no mixed-script stitching occurs.
 * (Vaccine/disease product names and dates stay in Latin digits — standard
 * practice in all three modes.)
 */

export type LanguageMode = "URDU_SCRIPT" | "ROMAN_URDU" | "ENGLISH";

export type MessageEventType = "vaccination" | "appointment" | "payment";

export interface TemplateParams {
  ownerName?: string | null;
  animalName?: string | null;
  vaccineName?: string | null;
  dueDate?: string | null; // preformatted with shared/format.formatDate
  reason?: string | null;
  appointmentDate?: string | null; // preformatted with shared/format.formatDateTime
  billNumber?: string | null;
  balance?: string | null; // preformatted with shared/format.formatPKR
  clinicName?: string;
}

export const LANGUAGE_MODES: LanguageMode[] = ["URDU_SCRIPT", "ROMAN_URDU", "ENGLISH"];

export function normalizeLanguageMode(raw: unknown, fallback: LanguageMode = "URDU_SCRIPT"): LanguageMode {
  const value = String(raw ?? "").toUpperCase().replace(/[-\s]/g, "_");
  return (LANGUAGE_MODES as string[]).includes(value) ? (value as LanguageMode) : fallback;
}

/**
 * The clinic-wide default language for owner messages
 * (VETFLOW_MESSAGE_LANG env var; URDU_SCRIPT by default). Safe to import on
 * the client — falls back when process/env are unavailable.
 */
export function clinicLanguage(): LanguageMode {
  try {
    const env = typeof process !== "undefined" ? (process as any).env : undefined;
    return normalizeLanguageMode(env?.VETFLOW_MESSAGE_LANG, "URDU_SCRIPT");
  } catch {
    return "URDU_SCRIPT";
  }
}

/** The clinic name used to sign messages (VETFLOW_CLINIC_NAME env var). */
export function clinicName(): string {
  try {
    const env = typeof process !== "undefined" ? (process as any).env : undefined;
    return (env?.VETFLOW_CLINIC_NAME as string) || "VetFlow";
  } catch {
    return "VetFlow";
  }
}

export function renderTemplate(event: MessageEventType, mode: LanguageMode, params: TemplateParams): string {
  const owner = params.ownerName?.trim() || "Owner";
  const clinic = params.clinicName?.trim() || "VetFlow";
  const animal = params.animalName?.trim() || "";
  const dueDate = params.dueDate?.trim() || "soon";
  const when = params.appointmentDate?.trim() || "";
  const reason = params.reason?.trim() || "appointment";
  const billNo = params.billNumber?.trim() || "";
  const balance = params.balance?.trim() || "0";

  if (mode === "URDU_SCRIPT") {
    switch (event) {
      case "vaccination":
        return `محترم ${owner}، آپ کے جانور '${animal}' کی ${params.vaccineName || "ویکسین"} ${dueDate} کو دینے کا وقت قریب ہے۔ براہِ کرم وقت پر اپائنٹمنٹ کروائیں۔ — ${clinic}`;
      case "appointment":
        return `یاد دہانی: آپ کی '${reason}' کی اپائنٹمنٹ ${when} کو مقرر ہے۔ براہِ کرم وقت پر پہنچیں۔ — ${clinic}`;
      case "payment":
        return `محترم ${owner}، آپ کا بل ${billNo} کی ادائیگی باقی ہے: ${balance}۔ براہِ کرم جلد ادائیگی مکمل کریں۔ شکریہ۔ — ${clinic}`;
    }
  }

  if (mode === "ROMAN_URDU") {
    switch (event) {
      case "vaccination":
        return `Muhtaram ${owner}, aap ke janwar '${animal}' ki ${params.vaccineName || "vaccine"} ${dueDate} ko dene ka waqt qareeb hai. Barah-e-karam waqt par appointment karwain. - ${clinic}`;
      case "appointment":
        return `Yaad-dahani: aap ki '${reason}' ki appointment ${when} ko muqarrar hai. Barah-e-karam waqt par pohnchein. - ${clinic}`;
      case "payment":
        return `Muhtaram ${owner}, aap ke bill ${billNo} ki adaigi baqi hai: ${balance}. Barah-e-karam jald adaigi mukammal karein. Shukriya. - ${clinic}`;
    }
  }

  // ENGLISH
  switch (event) {
    case "vaccination":
      return `Dear ${owner}, your animal '${animal}' is due for the ${params.vaccineName || "vaccine"} on ${dueDate}. Please book an appointment in time. - ${clinic}`;
    case "appointment":
      return `Reminder: your '${reason}' appointment is scheduled for ${when}. Please arrive on time. - ${clinic}`;
    case "payment":
      return `Dear ${owner}, your bill ${billNo} has an outstanding balance of ${balance}. Kindly clear it at your earliest. Thank you. - ${clinic}`;
  }
}

// ---------------------------------------------------------------------------
// Outbreak advisory (shareable client advisory snippet)
// ---------------------------------------------------------------------------

export interface OutbreakAdvisoryInput {
  diseaseName?: string | null;
  location?: string | null;
  province?: string | null;
  advisory?: string | null;
  reportedDate?: string | Date | null;
  affectedCount?: number | null;
}

/** Formats a copy/share-ready advisory snippet for a reported outbreak. */
export function buildOutbreakAdvisory(
  outbreak: OutbreakAdvisoryInput,
  mode: LanguageMode = "URDU_SCRIPT",
  clinic: string = "VetFlow",
): string {
  const disease = outbreak.diseaseName?.trim() || "Unknown disease";
  const place = outbreak.location?.trim() || outbreak.province?.trim() || "";
  const affected = outbreak.affectedCount ?? 0;
  const advisory = outbreak.advisory?.trim() || "";

  if (mode === "URDU_SCRIPT") {
    return [
      `⚠️ بیماری کی اطلاعات: ${disease}${place ? ` — ${place}` : ""}`,
      `متاثرہ جانور: ${affected}`,
      ...(advisory ? [advisory] : []),
      `— ${clinic}`,
    ].join("\n");
  }
  if (mode === "ROMAN_URDU") {
    return [
      `⚠️ Bimari ki ittilaa: ${disease}${place ? ` - ${place}` : ""}`,
      `Mutasira janwar: ${affected}`,
      ...(advisory ? [advisory] : []),
      `- ${clinic}`,
    ].join("\n");
  }
  return [
    `⚠️ Disease alert: ${disease}${place ? ` — ${place}` : ""}`,
    `Affected animals: ${affected}`,
    ...(advisory ? [advisory] : []),
    `- ${clinic}`,
  ].join("\n");
}
