export type PublicBiddingIdentitySource =
  | "pncp_title"
  | "pncp_html"
  | "object_text"
  | "attachment_text"
  | "api_fields"
  | "fallback";

export type PublicBiddingIdentityConfidence = "high" | "medium" | "low";

export type PublicBiddingIdentityCandidate = {
  value: string;
  source: PublicBiddingIdentitySource | string;
  confidence: PublicBiddingIdentityConfidence;
  reason: string;
};

export type PublicBiddingIdentity = {
  publicLabel: string | null;
  publicNumber: string | null;
  publicYear: string | null;
  modality: string | null;
  source: PublicBiddingIdentitySource;
  confidence: PublicBiddingIdentityConfidence;
  pncpControlNumber: string | null;
  rawCandidates: PublicBiddingIdentityCandidate[];
};

export type PublicBiddingIdentityInput = {
  pncpApiData?: Record<string, unknown> | null;
  pncpHtml?: string | null;
  pncpVisibleTitle?: string | null;
  title?: string | null;
  objectText?: string | null;
  objeto?: string | null;
  modalidade?: string | null;
  modalidadeNome?: string | null;
  modalidadeId?: number | string | null;
  numeroCompra?: string | number | null;
  anoCompra?: string | number | null;
  sequencialCompra?: string | number | null;
  numeroControlePNCP?: string | null;
  numeroControlePncp?: string | null;
  pncpControlNumber?: string | null;
  numeroContratacao?: string | number | null;
  tipoInstrumentoConvocatorioNome?: string | null;
  tipoInstrumentoConvocatorioCodigo?: string | number | null;
  attachmentTexts?: Array<string | null | undefined> | null;
  documentTexts?: Array<string | null | undefined> | null;
  extractedEditalText?: string | null;
  sourceReferences?: unknown;
};

type PatternMatch = {
  labelKind: string;
  modality: string | null;
  number: string;
  year: string | null;
  confidence: PublicBiddingIdentityConfidence;
  reason: string;
};

const FULL_PATTERNS: Array<{
  regex: RegExp;
  kind: string;
  modality?: string;
  numberGroup: number;
  yearGroup: number;
}> = [
  {
    regex: /\bEdital\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})/i,
    kind: "Edital",
    numberGroup: 1,
    yearGroup: 2
  },
  {
    regex: /\bAviso\s+de\s+Licita[cç][aã]o\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})/i,
    kind: "Aviso de Licitação",
    numberGroup: 1,
    yearGroup: 2
  },
  {
    regex: /\bPreg[aã]o\s*(Eletr[oô]nico|Presencial)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})/i,
    kind: "Pregão",
    numberGroup: 2,
    yearGroup: 3
  },
  {
    regex: /\bDispensa\s*(?:de\s*Licita[cç][aã]o)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})/i,
    kind: "Dispensa",
    numberGroup: 1,
    yearGroup: 2
  },
  {
    regex: /\bConcorr[eê]ncia\s*(Eletr[oô]nica)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})/i,
    kind: "Concorrência",
    numberGroup: 2,
    yearGroup: 3
  },
  {
    regex: /\bInexigibilidade\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})/i,
    kind: "Inexigibilidade",
    numberGroup: 1,
    yearGroup: 2
  },
  {
    regex: /\bPE\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})\s*\/\s*(20\d{2})/i,
    kind: "Pregão",
    modality: "Pregão Eletrônico",
    numberGroup: 1,
    yearGroup: 2
  }
];

const PARTIAL_OBJECT_PATTERNS: Array<{
  regex: RegExp;
  kind: string;
  modality?: string;
  numberGroup: number;
}> = [
  {
    regex: /\b(?:Disp\.?|Dispensa)(?:\s+de\s+Licita[cç][aã]o)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})(?!\s*\/)/i,
    kind: "Dispensa",
    numberGroup: 1
  },
  {
    regex: /\b(?:Preg[aã]o|PE)\s*(?:Eletr[oô]nico|Presencial)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})(?!\s*\/)/i,
    kind: "Pregão",
    numberGroup: 1
  },
  {
    regex: /\bEdital\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})(?!\s*\/)/i,
    kind: "Edital",
    numberGroup: 1
  },
  {
    regex: /\bConcorr[eê]ncia\s*(?:Eletr[oô]nica)?\s*(?:n[º°o.]*)?\s*[:\-]?\s*(\d{1,6})(?!\s*\/)/i,
    kind: "Concorrência",
    numberGroup: 1
  }
];

function compact(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(Math.trunc(value));
  }

  if (typeof value !== "string") {
    return "";
  }

  return value.replace(/\s+/g, " ").trim();
}

function firstString(...values: unknown[]) {
  return values.map(compact).find(Boolean) ?? null;
}

function readRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readApiValue(input: PublicBiddingIdentityInput, key: string) {
  const direct = readRecord(input)?.[key];
  if (direct !== undefined && direct !== null) return direct;
  return readRecord(input.pncpApiData)?.[key];
}

function normalizeModality(value: string | null | undefined) {
  const raw = compact(value);
  if (!raw) return null;

  const normalized = raw
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

  if (normalized.includes("pregao") && normalized.includes("eletron")) return "Pregão Eletrônico";
  if (normalized.includes("pregao") && normalized.includes("presencial")) return "Pregão Presencial";
  if (normalized.includes("pregao")) return "Pregão";
  if (normalized.includes("dispensa")) return "Dispensa";
  if (normalized.includes("concorrencia") && normalized.includes("eletron")) return "Concorrência Eletrônica";
  if (normalized.includes("concorrencia")) return "Concorrência";
  if (normalized.includes("inexigibilidade")) return "Inexigibilidade";
  if (normalized.includes("aviso")) return "Aviso de Licitação";
  if (normalized.includes("edital")) return "Edital";
  return raw;
}

function normalizeKind(kind: string, modality: string | null) {
  if (/^preg/i.test(kind)) return normalizeModality(modality ?? kind) ?? "Pregão";
  return normalizeModality(modality ?? kind) ?? kind;
}

function formatLabel(kind: string, number: string, year: string | null) {
  const normalizedKind = normalizeKind(kind, null);
  return `${normalizedKind} nº ${number}${year ? `/${year}` : ""}`;
}

function stripHtml(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&ordm;|&#186;|&#xBA;/gi, "º")
    .replace(/&deg;|&#176;/gi, "°")
    .replace(/&ccedil;/gi, "ç")
    .replace(/&atilde;/gi, "ã");
}

function extractHtmlTitleCandidates(html: string) {
  const candidates: string[] = [];
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];

  if (h1) candidates.push(stripHtml(h1));
  if (title) candidates.push(stripHtml(title));
  candidates.push(stripHtml(html).slice(0, 6000));

  return candidates;
}

function findFullPattern(text: string): PatternMatch | null {
  const normalizedText = compact(text);
  if (!normalizedText) return null;

  for (const pattern of FULL_PATTERNS) {
    const match = normalizedText.match(pattern.regex);
    const number = match?.[pattern.numberGroup];
    const year = match?.[pattern.yearGroup];
    if (!number || !year) continue;

    const rawModality = match?.[1] && Number(pattern.numberGroup) !== 1 ? match[1] : pattern.modality;
    const composedModality =
      pattern.kind === "Pregão" && rawModality
        ? `Pregão ${rawModality}`
        : pattern.kind === "Concorrência" && rawModality
          ? `Concorrência ${rawModality}`
          : rawModality;
    const modality = normalizeModality(composedModality ?? pattern.kind);
    const labelKind = pattern.modality ?? normalizeKind(pattern.kind, modality);
    return {
      labelKind,
      modality,
      number,
      year,
      confidence: "high",
      reason: "padrão público com modalidade e ano"
    };
  }

  return null;
}

function findPartialObjectPattern(
  text: string,
  fallbackYear: string | null
): PatternMatch | null {
  const normalizedText = compact(text);
  if (!normalizedText) return null;

  for (const pattern of PARTIAL_OBJECT_PATTERNS) {
    const match = normalizedText.match(pattern.regex);
    const number = match?.[pattern.numberGroup];
    if (!number) continue;

    return {
      labelKind: pattern.modality ?? pattern.kind,
      modality: normalizeModality(pattern.modality ?? pattern.kind),
      number,
      year: fallbackYear,
      confidence: fallbackYear ? "medium" : "low",
      reason: fallbackYear
        ? "padrão público sem ano combinado com ano da contratação"
        : "padrão público sem ano; mantido como candidato, não como identificação final"
    };
  }

  return null;
}

function pushCandidate(
  candidates: PublicBiddingIdentityCandidate[],
  match: PatternMatch,
  source: PublicBiddingIdentitySource,
  confidenceOverride?: PublicBiddingIdentityConfidence
) {
  candidates.push({
    value: formatLabel(match.labelKind, match.number, match.year),
    source,
    confidence: confidenceOverride ?? match.confidence,
    reason: match.reason
  });
}

function buildResult(
  match: PatternMatch | null,
  source: PublicBiddingIdentitySource,
  pncpControlNumber: string | null,
  candidates: PublicBiddingIdentityCandidate[],
  fallbackModality: string | null
): PublicBiddingIdentity {
  if (!match || match.confidence === "low") {
    return {
      publicLabel: null,
      publicNumber: null,
      publicYear: null,
      modality: fallbackModality,
      source: "fallback",
      confidence: "low",
      pncpControlNumber,
      rawCandidates: candidates
    };
  }

  return {
    publicLabel: formatLabel(match.labelKind, match.number, match.year),
    publicNumber: match.number,
    publicYear: match.year,
    modality: match.modality ?? fallbackModality,
    source,
    confidence: match.confidence,
    pncpControlNumber,
    rawCandidates: candidates
  };
}

function readSourceReferenceHints(sourceReferences: unknown) {
  const titles: string[] = [];
  const objects: string[] = [];
  const apiRecords: Record<string, unknown>[] = [];

  if (!Array.isArray(sourceReferences)) {
    return { titles, objects, apiRecords };
  }

  for (const item of sourceReferences) {
    const record = readRecord(item);
    if (!record) continue;

    const normalized = readRecord(record.pncp_normalized);
    const raw = readRecord(record.pncp_raw);
    if (raw) apiRecords.push(raw);
    if (normalized) apiRecords.push(normalized);

    const title = firstString(record.pncpVisibleTitle, normalized?.pncpVisibleTitle);
    if (title) titles.push(title);

    const objectText = firstString(
      normalized?.objeto,
      normalized?.objetoCompra,
      raw?.objetoCompra
    );
    if (objectText) objects.push(objectText);
  }

  return { titles, objects, apiRecords };
}

function resolveFromApiFields(
  input: PublicBiddingIdentityInput,
  fallbackModality: string | null,
  fallbackYear: string | null
): PatternMatch | null {
  const numeroCompra = firstString(
    readApiValue(input, "numeroCompra"),
    readApiValue(input, "numeroContratacao")
  );
  if (!numeroCompra) return null;

  const full = findFullPattern(`${fallbackModality ?? "Edital"} nº ${numeroCompra}`);
  if (full) {
    return {
      ...full,
      confidence: "medium",
      reason: "campo numeroCompra contém número/ano explícito"
    };
  }

  if (/^\d{1,6}$/.test(numeroCompra) && fallbackYear) {
    return {
      labelKind: fallbackModality ?? "Edital",
      modality: fallbackModality,
      number: numeroCompra,
      year: fallbackYear,
      confidence: "low",
      reason: "numeroCompra isolado; mantido como candidato fraco para evitar confundir código interno com edital"
    };
  }

  return null;
}

export function resolvePublicBiddingIdentity(
  input: PublicBiddingIdentityInput
): PublicBiddingIdentity {
  const sourceHints = readSourceReferenceHints(input.sourceReferences);
  const fallbackYear = firstString(readApiValue(input, "anoCompra"));
  const pncpControlNumber = firstString(
    input.pncpControlNumber,
    readApiValue(input, "numeroControlePNCP"),
    readApiValue(input, "numeroControlePncp"),
    readApiValue(input, "procurementId")
  );
  const fallbackModality = normalizeModality(
    firstString(
      input.modalidade,
      input.modalidadeNome,
      readApiValue(input, "modalidadeNome"),
      readApiValue(input, "modalidade"),
      readApiValue(input, "tipoInstrumentoConvocatorioNome")
    )
  );
  const rawCandidates: PublicBiddingIdentityCandidate[] = [];

  const titleTexts = [
    input.pncpVisibleTitle,
    input.title,
    ...sourceHints.titles
  ].map(compact).filter(Boolean);

  for (const text of titleTexts) {
    const match = findFullPattern(text);
    if (!match) continue;
    pushCandidate(rawCandidates, match, "pncp_title");
    return buildResult(match, "pncp_title", pncpControlNumber, rawCandidates, fallbackModality);
  }

  if (input.pncpHtml) {
    for (const text of extractHtmlTitleCandidates(input.pncpHtml)) {
      const match = findFullPattern(text);
      if (!match) continue;
      pushCandidate(rawCandidates, match, "pncp_html");
      return buildResult(match, "pncp_html", pncpControlNumber, rawCandidates, fallbackModality);
    }
  }

  const objectTexts = [
    input.objectText,
    input.objeto,
    readApiValue(input, "objetoCompra"),
    readApiValue(input, "objeto"),
    ...sourceHints.objects
  ].map(compact).filter(Boolean);

  for (const text of objectTexts) {
    const full = findFullPattern(text);
    if (full) {
      pushCandidate(rawCandidates, full, "object_text");
      return buildResult(full, "object_text", pncpControlNumber, rawCandidates, fallbackModality);
    }

    const partial = findPartialObjectPattern(text, fallbackYear);
    if (partial) {
      pushCandidate(rawCandidates, partial, "object_text");
      if (partial.confidence === "medium") {
        return buildResult(partial, "object_text", pncpControlNumber, rawCandidates, fallbackModality);
      }
    }
  }

  const attachmentTexts = [
    ...(input.attachmentTexts ?? []),
    ...(input.documentTexts ?? []),
    input.extractedEditalText
  ].map(compact).filter(Boolean);

  for (const text of attachmentTexts) {
    const match = findFullPattern(text.slice(0, 12000));
    if (!match) continue;
    pushCandidate(rawCandidates, match, "attachment_text");
    return buildResult(match, "attachment_text", pncpControlNumber, rawCandidates, fallbackModality);
  }

  const apiMatch = resolveFromApiFields(input, fallbackModality, fallbackYear);
  if (apiMatch) {
    pushCandidate(rawCandidates, apiMatch, "api_fields");
    if (apiMatch.confidence === "medium") {
      return buildResult(apiMatch, "api_fields", pncpControlNumber, rawCandidates, fallbackModality);
    }
  }

  for (const apiRecord of sourceHints.apiRecords) {
    const hinted = resolveFromApiFields(
      {
        ...input,
        pncpApiData: apiRecord
      },
      fallbackModality,
      fallbackYear
    );
    if (!hinted) continue;
    pushCandidate(rawCandidates, hinted, "api_fields");
  }

  return buildResult(null, "fallback", pncpControlNumber, rawCandidates, fallbackModality);
}

export function resolvePublicBiddingIdentityFromAnalysis(input: {
  editalNumber?: string | null;
  sourceReferences?: unknown;
  publicBiddingLabel?: string | null;
  publicBiddingNumber?: string | null;
  publicBiddingYear?: string | null;
  publicBiddingModality?: string | null;
  publicBiddingIdentitySource?: string | null;
  publicBiddingIdentityConfidence?: string | null;
  pncpControlNumber?: string | null;
}) {
  if (input.publicBiddingLabel && input.publicBiddingIdentityConfidence !== "low") {
    return {
      publicLabel: input.publicBiddingLabel,
      publicNumber: input.publicBiddingNumber ?? null,
      publicYear: input.publicBiddingYear ?? null,
      modality: input.publicBiddingModality ?? null,
      source: (input.publicBiddingIdentitySource as PublicBiddingIdentitySource) || "fallback",
      confidence: (input.publicBiddingIdentityConfidence as PublicBiddingIdentityConfidence) || "medium",
      pncpControlNumber: input.pncpControlNumber ?? null,
      rawCandidates: []
    } satisfies PublicBiddingIdentity;
  }

  return resolvePublicBiddingIdentity({
    title: input.editalNumber,
    sourceReferences: input.sourceReferences,
    pncpControlNumber: input.pncpControlNumber
  });
}

export function formatPublicBiddingDisplay(identity: PublicBiddingIdentity) {
  return identity.publicLabel ?? "Não identificado";
}
