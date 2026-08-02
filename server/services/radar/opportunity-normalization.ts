const commonAgencyWords = new Set([
  "orgao",
  "entidade",
  "municipio",
  "municipal",
  "prefeitura",
  "secretaria",
  "estado",
  "federal",
  "governo",
  "fundo",
  "instituto",
  "departamento",
  "superintendencia",
  "companhia"
]);

const objectStopWords = new Set([
  "para",
  "com",
  "dos",
  "das",
  "pela",
  "pelo",
  "por",
  "uma",
  "dos",
  "das",
  "sua",
  "seu",
  "contratacao",
  "aquisicao",
  "servico",
  "servicos",
  "fornecimento",
  "registro",
  "precos",
  "preco"
]);

export type DuplicateMatchKind = "STRONG" | "PROBABLE" | "WEAK" | "NONE";

export type OpportunityDuplicateCandidate = {
  id?: string | null;
  source?: string | null;
  agency?: string | null;
  agencyNormalized?: string | null;
  modality?: string | null;
  modalidadeNormalized?: string | null;
  processNumber?: string | null;
  externalProcessNumber?: string | null;
  procurementNumber?: string | null;
  objectSummary?: string | null;
  objetoCompra?: string | null;
  publicationDate?: Date | string | null;
  dataPublicacaoPncp?: Date | string | null;
  openingDate?: Date | string | null;
  dataAberturaProposta?: Date | string | null;
};

export type OpportunityDuplicateMatch = {
  kind: DuplicateMatchKind;
  matchedId: string | null;
  matchedSource: string | null;
  score: number;
  reason: string;
};

export function removeAccents(value: string | null | undefined) {
  return (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function normalizeSearchText(value: string | null | undefined) {
  return removeAccents(value)
    .toLowerCase()
    .replace(/[^a-z0-9\s/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeCnpj(value: string | null | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length === 14 ? digits : null;
}

export function normalizeNoticeNumber(value: string | null | undefined) {
  const normalized = normalizeSearchText(value)
    .replace(/\b(n|no|numero|nr|edital|aviso|pregao|concorrencia|dispensa|processo)\b/g, " ")
    .replace(/\s+/g, "")
    .trim();

  return normalized || null;
}

export function normalizeProcessNumber(value: string | null | undefined) {
  const normalized = normalizeSearchText(value)
    .replace(/\b(n|no|numero|nr|processo|proc)\b/g, " ")
    .replace(/\s+/g, "")
    .trim();

  return normalized || null;
}

export function normalizeAgencyName(value: string | null | undefined) {
  const normalized = normalizeSearchText(value)
    .split(/\s+/)
    .filter((token) => token.length > 1)
    .filter((token) => !commonAgencyWords.has(token))
    .join(" ");

  return normalized || normalizeSearchText(value);
}

export function normalizeModalityName(value: string | null | undefined) {
  const normalized = normalizeSearchText(value);

  if (/\bpregao\b/.test(normalized)) return "pregao";
  if (/\bconcorrencia\b/.test(normalized)) return "concorrencia";
  if (/\bdispensa\b/.test(normalized)) return "dispensa";
  if (/\binexigibilidade\b/.test(normalized)) return "inexigibilidade";
  if (/\bchamamento\b/.test(normalized)) return "chamamento publico";
  if (/\bleilao\b/.test(normalized)) return "leilao";
  if (/\bconcurso\b/.test(normalized)) return "concurso";

  return normalized;
}

export function normalizeObjectText(value: string | null | undefined) {
  return normalizeSearchText(value);
}

export function extractImportantObjectTokens(value: string | null | undefined, limit = 12) {
  return normalizeObjectText(value)
    .split(/\s+/)
    .filter((token) => token.length >= 5)
    .filter((token) => !objectStopWords.has(token))
    .slice(0, limit);
}

export function tokenOverlapSimilarity(left: string | null | undefined, right: string | null | undefined) {
  const leftTokens = new Set(
    normalizeObjectText(left)
      .split(/\s+/)
      .filter((token) => token.length >= 4)
      .filter((token) => !objectStopWords.has(token))
  );
  const rightTokens = new Set(
    normalizeObjectText(right)
      .split(/\s+/)
      .filter((token) => token.length >= 4)
      .filter((token) => !objectStopWords.has(token))
  );

  if (leftTokens.size === 0 || rightTokens.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const token of leftTokens) {
    if (rightTokens.has(token)) {
      intersection += 1;
    }
  }

  return intersection / Math.max(leftTokens.size, rightTokens.size);
}

export function compareOpportunityObjects(left: string | null | undefined, right: string | null | undefined) {
  return tokenOverlapSimilarity(left, right);
}

export function classifyOpportunityDuplicate(
  candidate: OpportunityDuplicateCandidate,
  existing: OpportunityDuplicateCandidate,
  options: { closeDateDays?: number } = {}
): OpportunityDuplicateMatch {
  const candidateAgency = normalizeAgencyName(candidate.agency ?? candidate.agencyNormalized);
  const existingAgency = normalizeAgencyName(existing.agency ?? existing.agencyNormalized);
  const agencyScore = tokenOverlapSimilarity(candidateAgency, existingAgency);
  const sameAgency = candidateAgency.length > 0 && existingAgency.length > 0 && agencyScore >= 0.55;

  const candidateModality = normalizeModalityName(candidate.modality ?? candidate.modalidadeNormalized);
  const existingModality = normalizeModalityName(existing.modality ?? existing.modalidadeNormalized);
  const sameModality =
    candidateModality.length > 0 &&
    existingModality.length > 0 &&
    (candidateModality === existingModality || tokenOverlapSimilarity(candidateModality, existingModality) >= 0.75);

  const candidateProcess = normalizeProcessNumber(candidate.processNumber ?? candidate.externalProcessNumber);
  const existingProcess = normalizeProcessNumber(existing.processNumber ?? existing.externalProcessNumber);
  const sameProcess = Boolean(candidateProcess && existingProcess && candidateProcess === existingProcess);

  const candidateNotice = normalizeNoticeNumber(candidate.procurementNumber);
  const existingNotice = normalizeNoticeNumber(existing.procurementNumber);
  const sameNotice = Boolean(candidateNotice && existingNotice && candidateNotice === existingNotice);

  const objectScore = compareOpportunityObjects(
    candidate.objectSummary ?? candidate.objetoCompra,
    existing.objectSummary ?? existing.objetoCompra
  );
  const closeDate = hasCloseOpportunityDate(candidate, existing, options.closeDateDays ?? 10);
  const matchedId = existing.id ?? null;
  const matchedSource = existing.source ?? null;

  if (sameAgency && sameModality && (sameProcess || sameNotice)) {
    return {
      kind: "STRONG",
      matchedId,
      matchedSource,
      score: Math.max(0.9, objectScore),
      reason: [
        "strong duplicate",
        sameProcess ? "same process number" : "same notice number",
        "same agency",
        "same modality"
      ].join("; ")
    };
  }

  if (sameAgency && objectScore >= 0.5 && closeDate) {
    return {
      kind: "PROBABLE",
      matchedId,
      matchedSource,
      score: objectScore,
      reason: "probable duplicate; same agency, similar object and close publication/opening date"
    };
  }

  if (objectScore >= 0.62) {
    return {
      kind: "WEAK",
      matchedId,
      matchedSource,
      score: objectScore,
      reason: "weak duplicate signal; similar object only"
    };
  }

  return {
    kind: "NONE",
    matchedId: null,
    matchedSource: null,
    score: objectScore,
    reason: "no duplicate signal"
  };
}

function hasCloseOpportunityDate(
  candidate: OpportunityDuplicateCandidate,
  existing: OpportunityDuplicateCandidate,
  closeDateDays: number
) {
  const candidateDates = [
    parseOpportunityDate(candidate.publicationDate ?? candidate.dataPublicacaoPncp),
    parseOpportunityDate(candidate.openingDate ?? candidate.dataAberturaProposta)
  ].filter((date): date is Date => date !== null);
  const existingDates = [
    parseOpportunityDate(existing.publicationDate ?? existing.dataPublicacaoPncp),
    parseOpportunityDate(existing.openingDate ?? existing.dataAberturaProposta)
  ].filter((date): date is Date => date !== null);

  for (const left of candidateDates) {
    for (const right of existingDates) {
      const diffDays = Math.abs(left.getTime() - right.getTime()) / 86_400_000;
      if (diffDays <= closeDateDays) {
        return true;
      }
    }
  }

  return false;
}

function parseOpportunityDate(value: Date | string | null | undefined) {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}


/**
 * Build broad search text: object + agency + city + process
 * Used for free-text search where finding by agency/city name is useful
 */
export function buildSearchText(
  objetoCompra: string | null,
  agency: string | null,
  city: string | null,
  externalProcessNumber: string | null
): string {
  return normalizeSearchText(
    [objetoCompra, agency, city, externalProcessNumber].filter(Boolean).join(' ')
  ) ?? '';
}

/**
 * Build narrow search text: object + process only
 * Used for criteria matching where false positives from agency names are undesirable
 */
export function buildObjectText(
  objetoCompra: string | null,
  externalProcessNumber: string | null
): string {
  return normalizeSearchText(
    [objetoCompra, externalProcessNumber].filter(Boolean).join(' ')
  ) ?? '';
}

