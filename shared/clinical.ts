/**
 * Clinical heuristics shared by server and client:
 *  - antibiotic detection in free-text treatment/medication fields
 *  - repeat-antibiotic (AMR) flagging within a configurable window
 */

/** Antibiotic families commonly used in Pakistani veterinary practice. */
export const ANTIBIOTIC_TERMS: string[] = [
  "oxytetracycline",
  "tetracycline",
  "amoxicillin",
  "penicillin",
  "gentamicin",
  "amikacin",
  "streptomycin",
  "enrofloxacin",
  "ciprofloxacin",
  "marbofloxacin",
  "metronidazole",
  "doxycycline",
  "tylosin",
  "trimethoprim",
  "sulfa",
  "sulfadimidine",
  "cephalexin",
  "ceftiofur",
  "lincomycin",
  "erythromycin",
  "florfenicol",
  "tiamulin",
];

export interface ClinicalVisit {
  id?: number;
  visitDate?: string | Date | null;
  treatment?: string | null;
  medications?: string | null;
}

/** Returns the antibiotic terms mentioned in the given free text (lowercased). */
export function detectAntibiotics(text: string | null | undefined): string[] {
  if (!text) return [];
  const haystack = text.toLowerCase();
  return ANTIBIOTIC_TERMS.filter((term) => haystack.includes(term));
}

export interface AmrAssessment {
  /** True when two or more antibiotic visits fall within the window. */
  flagged: boolean;
  /** Number of antibiotic visits found (all time). */
  count: number;
  /** Antibiotic visits inside the current window (newest-first). */
  recent: { visitDate: string; terms: string[] }[];
  windowDays: number;
}

/**
 * Non-blocking AMR flag: an animal is flagged when two or more visits that
 * mention antibiotics occurred within `windowDays` of each other.
 */
export function assessAmr(visits: ClinicalVisit[], windowDays = 30): AmrAssessment {
  const antibioticVisits = visits
    .map((v) => {
      const terms = detectAntibiotics(`${v.medications ?? ""} ${v.treatment ?? ""}`);
      const when = v.visitDate ? new Date(v.visitDate).getTime() : null;
      return { when, terms, visitDate: v.visitDate ? new Date(v.visitDate) : null };
    })
    .filter((v) => v.terms.length > 0 && v.when != null)
    .sort((a, b) => (b.when as number) - (a.when as number));

  const windowMs = windowDays * 24 * 60 * 60 * 1000;
  let flagged = false;
  const recent: { visitDate: string; terms: string[] }[] = [];

  for (const v of antibioticVisits) {
    if (v.when != null && (Date.now() - v.when) <= windowMs) {
      recent.push({ visitDate: (v.visitDate as Date).toISOString(), terms: v.terms });
    }
  }

  // Any two antibiotic visits within the window of each other (recent ones,
  // measured from the newest) -> flag. The newest visit inside the window
  // counts as the anchor; a second within the window means repeat use.
  if (recent.length >= 2) flagged = true;

  return { flagged, count: antibioticVisits.length, recent, windowDays };
}
