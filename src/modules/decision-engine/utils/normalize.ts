import { normalizeSearchText } from "@/lib/text";

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeText(value?: string | null): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function normalizeComparableText(value?: string | null): string {
  return normalizeSearchText(normalizeText(value));
}

export const normalizeForComparison = normalizeComparableText;

export function normalizeStringArray(values?: string[] | null, maxItems = 30): string[] {
  return [...new Set((values ?? []).map((item) => normalizeText(item)).filter(Boolean))].slice(
    0,
    maxItems
  );
}

export function createDecisionId(prefix: string, value: string, index = 0): string {
  const normalized = normalizeComparableText(value)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  return `${prefix}-${normalized || "item"}-${index + 1}`;
}

export function hasTextSignal(text: string, values?: string[] | null): boolean {
  const normalizedText = normalizeComparableText(text);

  return normalizeStringArray(values).some((value) => {
    const normalizedValue = normalizeComparableText(value);
    return normalizedValue.length >= 3 && normalizedText.includes(normalizedValue);
  });
}

export function matchesAnyTerm(text: string, terms?: string[] | null): boolean {
  return countMatchedTerms(text, terms) > 0;
}

export function countMatchedTerms(text: string, terms?: string[] | null): number {
  const normalizedText = normalizeComparableText(text);

  if (!normalizedText) {
    return 0;
  }

  return normalizeStringArray(terms).filter((term) => {
    const normalizedTerm = normalizeComparableText(term);

    if (normalizedTerm.length < 3) {
      return false;
    }

    if (normalizedText.includes(normalizedTerm)) {
      return true;
    }

    const tokens = normalizedTerm.split(/\s+/).filter((token) => token.length >= 3);
    return tokens.length >= 2 && tokens.every((token) => normalizedText.includes(token));
  }).length;
}

export function ratioMatchedTerms(text: string, terms?: string[] | null): number {
  const normalizedTerms = normalizeStringArray(terms);

  if (normalizedTerms.length === 0) {
    return 0;
  }

  return countMatchedTerms(text, normalizedTerms) / normalizedTerms.length;
}
