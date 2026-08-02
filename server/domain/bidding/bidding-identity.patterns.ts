/**
 * Bidding Identity Patterns — Regex patterns for identity extraction.
 *
 * Centralized patterns used by the resolver to extract
 * bidding numbers, years, and modalities from text.
 */

export type BiddingIdentityConfidence = "high" | "medium" | "low";

export type PatternMatch = {
  labelKind: string;
  number: string;
  year: string | null;
  inferredType: string | null;
  confidence: BiddingIdentityConfidence;
  reason: string;
};

// ─── Full Patterns (with number and optional year) ──────────────────────────

export const FULL_PATTERNS = [
  {
    regex: /\bEdital\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})\b/i,
    kind: "Edital",
    numberGroup: 1,
    yearGroup: 2
  },
  {
    regex: /\bPreg[aã]o\s*(Eletr[oô]nico|Presencial)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})\b/i,
    kind: "Pregão",
    typeGroup: 1,
    numberGroup: 2,
    yearGroup: 3
  },
  {
    regex: /\bPE\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})\b/i,
    kind: "Pregão",
    numberGroup: 1,
    yearGroup: 2
  },
  {
    regex: /\bDispensa\s*(Eletr[oô]nica|de\s*Licita[cç][aã]o)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})\b/i,
    kind: "Dispensa",
    typeGroup: 1,
    numberGroup: 2,
    yearGroup: 3
  },
  {
    regex: /\bDISP\.?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})(?:\s*\/\s*(20\d{2}))?\b/i,
    kind: "Dispensa",
    numberGroup: 1,
    yearGroup: 2
  },
  {
    regex: /\bConcorr[eê]ncia\s*(Eletr[oô]nica|Presencial)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})\b/i,
    kind: "Concorrência",
    typeGroup: 1,
    numberGroup: 2,
    yearGroup: 3
  },
  {
    regex: /\bInexigibilidade\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})\b/i,
    kind: "Inexigibilidade",
    numberGroup: 1,
    yearGroup: 2
  }
] as const;

// ─── Pattern Matching ───────────────────────────────────────────────────────

function compact(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function firstString(...values: unknown[]): string | null {
  return values.map(compact).find(Boolean) ?? null;
}

export function findPattern(
  text: string,
  source: string,
  fallbackYear: string | null,
  publicBiddingType: string | null
): PatternMatch | null {
  const normalizedText = compact(text);
  if (!normalizedText) return null;

  for (const pattern of FULL_PATTERNS) {
    const match = normalizedText.match(pattern.regex);
    const number = match?.[pattern.numberGroup];
    const explicitYear = match?.[pattern.yearGroup];
    if (!number) continue;

    // Skip if it's a modalidadeId (MOD. suffix)
    if (/\bMOD\.?\s*$/i.test(normalizedText.slice(Math.max(0, (match.index ?? 0) - 8), match.index))) {
      continue;
    }

    const year = explicitYear ?? (pattern.kind === "Dispensa" ? fallbackYear : null);
    const confidence: "high" | "medium" | "low" =
      year ? (source === "attachment_text" ? "medium" : "high") : "medium";

    return {
      labelKind: pattern.kind === "Edital" && publicBiddingType ? publicBiddingType : pattern.kind,
      number,
      year,
      inferredType: publicBiddingType,
      confidence,
      reason: year ? "padrão público com número e ano" : "padrão público sem ano"
    };
  }

  return null;
}
