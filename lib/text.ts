const TOKEN_SEPARATOR = /[^a-z0-9]+/g;

const HTML_ENTITY_MAP: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  nbsp: " ",
  quot: "\""
};

export function decodeHtmlEntities(value: string) {
  return value
    .replace(/&#(\d+);/g, (match, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    })
    .replace(/&#x([0-9a-f]+);/gi, (match, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    })
    .replace(/&([a-z]+);/gi, (match, name: string) => HTML_ENTITY_MAP[name.toLowerCase()] ?? match);
}

export function stripHtmlToText(value: string | null | undefined) {
  return decodeHtmlEntities(value ?? "")
    .replace(/<\s*(?:br|\/p|\/div|\/li|\/tr)\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeSearchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[º°]/g, "o")
    .replace(/ª/g, "a")
    .toLowerCase()
    .replace(/[^a-z0-9/.\-%]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function splitSearchTokens(value: string) {
  return normalizeSearchText(value).split(TOKEN_SEPARATOR).filter(Boolean);
}

export function uniqueTokens(tokens: string[]) {
  return [...new Set(tokens)];
}

export function countSignalHits(normalizedText: string, signals: string[]) {
  const seen = new Set<string>();
  let hits = 0;

  for (const signal of signals) {
    const normalizedSignal = normalizeSearchText(signal);

    if (!normalizedSignal || seen.has(normalizedSignal)) {
      continue;
    }

    if (normalizedText.includes(normalizedSignal)) {
      hits += 1;
      seen.add(normalizedSignal);
    }
  }

  return hits;
}

export function extractMeaningfulTokens(
  value: string,
  stopwords: ReadonlySet<string>,
  minLength = 3
) {
  return uniqueTokens(
    splitSearchTokens(value).filter(
      (token) => token.length >= minLength && !stopwords.has(token) && !/^\d+$/.test(token)
    )
  );
}

/**
 * Extracts tokens for highlighting purposes, preserving meaningful search terms
 * while removing stop words and short tokens. Used for consistent highlighting
 * that matches the actual search behavior.
 */
export function extractHighlightTokens(value: string): string[] {
  const STOP_WORDS = new Set([
    "a", "ao", "aos", "as", "o", "os", "as", "um", "uma", "uns", "umas",
    "de", "da", "do", "das", "dos", "em", "na", "no", "nas", "nos",
    "por", "para", "com", "sem", "sob", "sobre", "entre", "até", "ao",
    "que", "quem", "onde", "como", "quando", "qual", "quais", "seu", "sua"
  ]);

  return splitSearchTokens(value).filter(
    (token) => token.length >= 2 && !STOP_WORDS.has(token)
  );
}
