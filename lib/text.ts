const TOKEN_SEPARATOR = /[^a-z0-9]+/g;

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
