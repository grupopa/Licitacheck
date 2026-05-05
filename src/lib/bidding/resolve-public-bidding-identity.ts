export type PublicBiddingIdentitySource =
  | "pncp_structured_data"
  | "pncp_title"
  | "pncp_html"
  | "object_text"
  | "attachment_text"
  | "api_fields"
  | "manual"
  | "fallback";

export type PublicBiddingIdentityConfidence = "high" | "medium" | "low";

export type PublicBiddingIdentityCandidate = {
  value: string;
  source: PublicBiddingIdentitySource | string;
  confidence: PublicBiddingIdentityConfidence;
  reason: string;
};

export type PublicBiddingIdentity = {
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingType: string | null;
  pncpControlNumber: string | null;
  pncpVisibleTitle: string | null;
  disputeMode: string | null;
  priceRegistration: boolean | null;
  buyerName: string | null;
  buyerUnit: string | null;
  location: string | null;
  proposalStartAt: string | null;
  proposalEndAt: string | null;
  estimatedValue: number | null;
  source: PublicBiddingIdentitySource;
  confidence: PublicBiddingIdentityConfidence;
  rawCandidates: PublicBiddingIdentityCandidate[];
  publicLabel: string | null;
  publicNumber: string | null;
  publicYear: string | null;
  modality: string | null;
};

export type PublicBiddingIdentityInput = {
  rawPncpData?: Record<string, unknown> | null;
  pncpApiData?: Record<string, unknown> | null;
  normalizedContract?: Record<string, unknown> | null;
  pncpHtml?: string | null;
  pncpVisibleTitle?: string | null;
  title?: string | null;
  objectText?: string | null;
  objeto?: string | null;
  modalidade?: string | null;
  modalidadeNome?: string | null;
  modalidadeContratacao?: string | null;
  modalidadeId?: number | string | null;
  modoDisputa?: string | null;
  modoDisputaNome?: string | null;
  tipo?: string | null;
  tipoInstrumentoConvocatorioNome?: string | null;
  tipoInstrumentoConvocatorioCodigo?: string | number | null;
  numeroCompra?: string | number | null;
  anoCompra?: string | number | null;
  sequencialCompra?: string | number | null;
  numeroControlePNCP?: string | null;
  numeroControlePncp?: string | null;
  pncpControlNumber?: string | null;
  numeroContratacao?: string | number | null;
  numeroProcesso?: string | number | null;
  numeroEdital?: string | number | null;
  numeroInstrumento?: string | number | null;
  registroPreco?: boolean | string | null;
  priceRegistration?: boolean | string | null;
  buyerName?: string | null;
  buyerUnit?: string | null;
  location?: string | null;
  proposalStartAt?: string | null;
  proposalEndAt?: string | null;
  estimatedValue?: unknown;
  attachmentTexts?: Array<string | null | undefined> | null;
  documentTexts?: Array<string | null | undefined> | null;
  extractedEditalText?: string | null;
  sourceReferences?: unknown;
};

type PatternMatch = {
  labelKind: string;
  number: string;
  year: string | null;
  inferredType: string | null;
  confidence: PublicBiddingIdentityConfidence;
  reason: string;
};

const FULL_PATTERNS: Array<{
  regex: RegExp;
  kind: string;
  numberGroup: number;
  yearGroup: number;
  typeGroup?: number;
}> = [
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
];

function compact(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim();
}

function firstString(...values: unknown[]) {
  return values.map(compact).find(Boolean) ?? null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readApiValue(input: PublicBiddingIdentityInput, key: string) {
  for (const record of [input, input.normalizedContract, input.rawPncpData, input.pncpApiData]) {
    const value = asRecord(record)?.[key];
    if (value !== undefined && value !== null && compact(value)) return value;
  }
  return null;
}

function normalizeText(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

function isElectronic(input: PublicBiddingIdentityInput) {
  const joined = [
    input.modalidade,
    input.modalidadeNome,
    input.modalidadeContratacao,
    input.modoDisputa,
    input.modoDisputaNome,
    input.tipo,
    input.tipoInstrumentoConvocatorioNome,
    readApiValue(input, "modalidadeNome"),
    readApiValue(input, "modoDisputaNome"),
    readApiValue(input, "tipo"),
    readApiValue(input, "forma")
  ].map(compact).join(" ");
  return /\beletron/i.test(normalizeText(joined));
}

export function normalizePublicBiddingModalityAndType(input: PublicBiddingIdentityInput): {
  publicBiddingModality: string | null;
  publicBiddingType: string | null;
} {
  const raw = firstString(
    input.modalidadeContratacao,
    input.modalidade,
    input.modalidadeNome,
    readApiValue(input, "modalidadeContratacao"),
    readApiValue(input, "modalidadeNome"),
    readApiValue(input, "modalidade"),
    input.tipoInstrumentoConvocatorioNome,
    readApiValue(input, "tipoInstrumentoConvocatorioNome")
  );
  if (!raw) return { publicBiddingModality: null, publicBiddingType: null };

  const normalized = normalizeText(raw);
  const electronic = isElectronic(input);
  const presencial = /\bpresencial\b/i.test(normalized);

  const base =
    normalized.includes("pregao") ? "Pregão" :
    normalized.includes("dispensa") ? "Dispensa" :
    normalized.includes("concorrencia") ? "Concorrência" :
    normalized.includes("inexigibilidade") ? "Inexigibilidade" :
    normalized.includes("leilao") ? "Leilão" :
    normalized.includes("concurso") ? "Concurso" :
    normalized.includes("credenciamento") ? "Credenciamento" :
    normalized.includes("dialogo competitivo") ? "Diálogo Competitivo" :
    normalized.includes("chamamento publico") ? "Chamamento Público" :
    raw.replace(/\s*-\s*/g, " ").replace(/\s+/g, " ").trim();

  let type = base;
  if (base === "Pregão") type = electronic ? "Pregão Eletrônico" : presencial ? "Pregão Presencial" : raw.includes("-") ? "Pregão" : raw;
  if (base === "Dispensa") type = electronic ? "Dispensa Eletrônica" : normalized.includes("de licitacao") ? "Dispensa de Licitação" : raw;
  if (base === "Concorrência") type = electronic ? "Concorrência Eletrônica" : presencial ? "Concorrência Presencial" : raw;

  return {
    publicBiddingModality: base,
    publicBiddingType: type.replace(/\s*-\s*/g, " ").replace(/\s+/g, " ").trim()
  };
}

function normalizeTypeFromMatch(kind: string, matchType: string | undefined, inputType: string | null) {
  if (kind === "PE") return "Pregão Eletrônico";
  if (!matchType) return inputType;
  const normalized = normalizeText(matchType);
  if (kind === "Pregão" && normalized.includes("eletron")) return "Pregão Eletrônico";
  if (kind === "Pregão" && normalized.includes("presencial")) return "Pregão Presencial";
  if (kind === "Dispensa" && normalized.includes("eletron")) return "Dispensa Eletrônica";
  if (kind === "Dispensa" && normalized.includes("licitacao")) return "Dispensa de Licitação";
  if (kind === "Concorrência" && normalized.includes("eletron")) return "Concorrência Eletrônica";
  if (kind === "Concorrência" && normalized.includes("presencial")) return "Concorrência Presencial";
  return inputType;
}

function findPattern(text: string, source: PublicBiddingIdentitySource, fallbackYear: string | null, inputType: string | null): PatternMatch | null {
  const normalizedText = compact(text);
  if (!normalizedText) return null;

  for (const pattern of FULL_PATTERNS) {
    const match = normalizedText.match(pattern.regex);
    const number = match?.[pattern.numberGroup];
    const explicitYear = match?.[pattern.yearGroup];
    if (!number) continue;
    if (/\bMOD\.?\s*$/i.test(normalizedText.slice(Math.max(0, (match.index ?? 0) - 8), match.index))) continue;

    const year = explicitYear ?? (pattern.kind === "Dispensa" ? fallbackYear : null);
    const confidence: PublicBiddingIdentityConfidence = year ? (source === "attachment_text" ? "medium" : "high") : "medium";
    return {
      labelKind: pattern.kind === "Edital" && inputType ? inputType : normalizeTypeFromMatch(pattern.kind, pattern.typeGroup ? match?.[pattern.typeGroup] : undefined, inputType) ?? pattern.kind,
      number,
      year,
      inferredType: normalizeTypeFromMatch(pattern.kind, pattern.typeGroup ? match?.[pattern.typeGroup] : undefined, inputType),
      confidence,
      reason: year ? "padrão público com número e ano" : "padrão público sem ano"
    };
  }

  return null;
}

function stripHtml(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&ordm;|&#186;|&#xBA;/gi, "º")
    .replace(/&deg;|&#176;/gi, "°");
}

function pushCandidate(candidates: PublicBiddingIdentityCandidate[], match: PatternMatch, source: PublicBiddingIdentitySource) {
  candidates.push({
    value: formatLabel(match.labelKind, match.number, match.year),
    source,
    confidence: match.confidence,
    reason: match.reason
  });
}

function formatLabel(kind: string, number: string, year: string | null) {
  return `${kind} nº ${number}${year ? `/${year}` : ""}`;
}

function readSourceReferenceHints(sourceReferences: unknown) {
  const titles: string[] = [];
  const objects: string[] = [];
  const apiRecords: Record<string, unknown>[] = [];
  if (!Array.isArray(sourceReferences)) return { titles, objects, apiRecords };

  for (const item of sourceReferences) {
    const record = asRecord(item);
    if (!record) continue;
    const normalized = asRecord(record.pncp_normalized);
    const raw = asRecord(record.pncp_raw);
    if (raw) apiRecords.push(raw);
    if (normalized) apiRecords.push(normalized);
    const title = firstString(record.pncpVisibleTitle, normalized?.pncpVisibleTitle);
    if (title) titles.push(title);
    const objectText = firstString(normalized?.objeto, normalized?.objetoCompra, raw?.objetoCompra);
    if (objectText) objects.push(objectText);
  }
  return { titles, objects, apiRecords };
}

function parseBoolean(value: unknown) {
  if (typeof value === "boolean") return value;
  const normalized = normalizeText(compact(value));
  if (["sim", "true", "s"].includes(normalized)) return true;
  if (["nao", "false", "n"].includes(normalized)) return false;
  return null;
}

function parseNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = compact(value);
  if (!text) return null;
  const compacted = text.replace(/[^\d,.-]/g, "");
  const lastComma = compacted.lastIndexOf(",");
  const lastDot = compacted.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  const normalized =
    decimalIndex >= 0
      ? `${compacted.slice(0, decimalIndex).replace(/[^\d-]/g, "") || "0"}.${compacted.slice(decimalIndex + 1).replace(/[^\d]/g, "")}`
      : compacted.replace(/[^\d-]/g, "");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function makeResult(input: {
  match: PatternMatch | null;
  source: PublicBiddingIdentitySource;
  candidates: PublicBiddingIdentityCandidate[];
  modality: string | null;
  type: string | null;
  pncpControlNumber: string | null;
  pncpVisibleTitle: string | null;
  disputeMode: string | null;
  priceRegistration: boolean | null;
  buyerName: string | null;
  buyerUnit: string | null;
  location: string | null;
  proposalStartAt: string | null;
  proposalEndAt: string | null;
  estimatedValue: number | null;
}): PublicBiddingIdentity {
  const label = input.match ? formatLabel(input.match.labelKind, input.match.number, input.match.year) : null;
  const confidence = input.match?.confidence ?? (input.modality || input.type ? "medium" : "low");
  const source = input.match ? input.source : "fallback";
  const type = input.match?.inferredType ?? input.type;
  const result = {
    publicBiddingLabel: label,
    publicBiddingNumber: input.match?.number ?? null,
    publicBiddingYear: input.match?.year ?? null,
    publicBiddingModality: input.modality,
    publicBiddingType: type,
    pncpControlNumber: input.pncpControlNumber,
    pncpVisibleTitle: input.pncpVisibleTitle,
    disputeMode: input.disputeMode,
    priceRegistration: input.priceRegistration,
    buyerName: input.buyerName,
    buyerUnit: input.buyerUnit,
    location: input.location,
    proposalStartAt: input.proposalStartAt,
    proposalEndAt: input.proposalEndAt,
    estimatedValue: input.estimatedValue,
    source,
    confidence,
    rawCandidates: input.candidates,
    publicLabel: label,
    publicNumber: input.match?.number ?? null,
    publicYear: input.match?.year ?? null,
    modality: type ?? input.modality
  } satisfies PublicBiddingIdentity;

  return result;
}

function resolveApiFieldMatch(input: PublicBiddingIdentityInput, fallbackYear: string | null, publicBiddingType: string | null) {
  const number = firstString(
    input.numeroEdital,
    readApiValue(input, "numeroEdital"),
    input.numeroInstrumento,
    readApiValue(input, "numeroInstrumento"),
    input.numeroCompra,
    input.numeroContratacao,
    readApiValue(input, "numeroCompra"),
    readApiValue(input, "numeroContratacao")
  );
  if (!number) return null;

  const full = findPattern(`${publicBiddingType ?? "Edital"} nº ${number}`, "pncp_structured_data", fallbackYear, publicBiddingType);
  if (full?.year) {
    return { ...full, confidence: "high" as const, reason: "campo estruturado seguro da API PNCP" };
  }
  if (/^\d{1,6}$/.test(number) && fallbackYear) {
    return {
      labelKind: publicBiddingType ?? "Edital",
      number,
      year: fallbackYear,
      inferredType: publicBiddingType,
      confidence: "high" as const,
      reason: "numeroCompra e anoCompra estruturados no PNCP"
    };
  }
  return null;
}

export function resolvePublicBiddingIdentity(input: PublicBiddingIdentityInput): PublicBiddingIdentity {
  const hints = readSourceReferenceHints(input.sourceReferences);
  const fallbackYear = firstString(input.anoCompra, readApiValue(input, "anoCompra"));
  const pncpControlNumber = firstString(
    input.pncpControlNumber,
    input.numeroControlePNCP,
    input.numeroControlePncp,
    readApiValue(input, "numeroControlePNCP"),
    readApiValue(input, "numeroControlePncp"),
    readApiValue(input, "procurementId")
  );
  const pncpVisibleTitle = firstString(input.pncpVisibleTitle, input.title, ...hints.titles);
  const disputeMode = firstString(input.modoDisputa, input.modoDisputaNome, readApiValue(input, "modoDisputaNome"), readApiValue(input, "modoDisputa"));
  const priceRegistration = parseBoolean(input.priceRegistration) ?? parseBoolean(input.registroPreco) ?? parseBoolean(readApiValue(input, "registroPreco"));
  const buyerName = firstString(input.buyerName, readApiValue(input, "buyerName"), readApiValue(input, "orgaoComprador"));
  const buyerUnit = firstString(input.buyerUnit, readApiValue(input, "buyerUnit"), readApiValue(input, "unidadeCompradora"));
  const location = firstString(input.location, readApiValue(input, "location"), readApiValue(input, "local"));
  const proposalStartAt = firstString(input.proposalStartAt, readApiValue(input, "proposalStartAt"), readApiValue(input, "dataAberturaProposta"));
  const proposalEndAt = firstString(input.proposalEndAt, readApiValue(input, "proposalEndAt"), readApiValue(input, "dataEncerramentoProposta"));
  const estimatedValue = parseNumber(input.estimatedValue) ?? parseNumber(readApiValue(input, "estimatedValue")) ?? parseNumber(readApiValue(input, "valorTotalEstimado"));
  const { publicBiddingModality, publicBiddingType } = normalizePublicBiddingModalityAndType(input);
  const rawCandidates: PublicBiddingIdentityCandidate[] = [];

  const apiMatch = resolveApiFieldMatch(input, fallbackYear, publicBiddingType);
  if (apiMatch) {
    pushCandidate(rawCandidates, apiMatch, "pncp_structured_data");
  }

  for (const text of [pncpVisibleTitle, input.pncpVisibleTitle, input.title, ...hints.titles].map(compact).filter(Boolean)) {
    const match = findPattern(text, "pncp_title", fallbackYear, publicBiddingType);
    if (!match) continue;
    pushCandidate(rawCandidates, match, "pncp_title");
    return makeResult({ match, source: "pncp_title", candidates: rawCandidates, modality: publicBiddingModality, type: publicBiddingType, pncpControlNumber, pncpVisibleTitle, disputeMode, priceRegistration, buyerName, buyerUnit, location, proposalStartAt, proposalEndAt, estimatedValue });
  }

  if (apiMatch) {
    return makeResult({ match: apiMatch, source: "pncp_structured_data", candidates: rawCandidates, modality: publicBiddingModality, type: publicBiddingType, pncpControlNumber, pncpVisibleTitle, disputeMode, priceRegistration, buyerName, buyerUnit, location, proposalStartAt, proposalEndAt, estimatedValue });
  }

  if (input.pncpHtml) {
    const htmlText = stripHtml(input.pncpHtml).slice(0, 6000);
    const match = findPattern(htmlText, "pncp_html", fallbackYear, publicBiddingType);
    if (match) {
      pushCandidate(rawCandidates, match, "pncp_html");
      return makeResult({ match, source: "pncp_html", candidates: rawCandidates, modality: publicBiddingModality, type: publicBiddingType, pncpControlNumber, pncpVisibleTitle, disputeMode, priceRegistration, buyerName, buyerUnit, location, proposalStartAt, proposalEndAt, estimatedValue });
    }
  }

  for (const text of [input.objectText, input.objeto, readApiValue(input, "objetoCompra"), readApiValue(input, "objeto"), ...hints.objects].map(compact).filter(Boolean)) {
    const match = findPattern(text, "object_text", fallbackYear, publicBiddingType);
    if (!match) continue;
    pushCandidate(rawCandidates, match, "object_text");
    if (match.year || (Boolean(publicBiddingType) && match.inferredType === publicBiddingType)) {
      return makeResult({ match, source: "object_text", candidates: rawCandidates, modality: publicBiddingModality, type: publicBiddingType, pncpControlNumber, pncpVisibleTitle, disputeMode, priceRegistration, buyerName, buyerUnit, location, proposalStartAt, proposalEndAt, estimatedValue });
    }
  }

  for (const text of [...(input.attachmentTexts ?? []), ...(input.documentTexts ?? []), input.extractedEditalText].map(compact).filter(Boolean)) {
    const match = findPattern(text.slice(0, 12000), "attachment_text", fallbackYear, publicBiddingType);
    if (!match) continue;
    pushCandidate(rawCandidates, match, "attachment_text");
    return makeResult({ match, source: "attachment_text", candidates: rawCandidates, modality: publicBiddingModality, type: publicBiddingType, pncpControlNumber, pncpVisibleTitle, disputeMode, priceRegistration, buyerName, buyerUnit, location, proposalStartAt, proposalEndAt, estimatedValue });
  }

  for (const apiRecord of hints.apiRecords) {
    const match = resolveApiFieldMatch({ ...input, pncpApiData: apiRecord }, fallbackYear, publicBiddingType);
    if (!match) continue;
    pushCandidate(rawCandidates, match, "api_fields");
    return makeResult({ match, source: "api_fields", candidates: rawCandidates, modality: publicBiddingModality, type: publicBiddingType, pncpControlNumber, pncpVisibleTitle, disputeMode, priceRegistration, buyerName, buyerUnit, location, proposalStartAt, proposalEndAt, estimatedValue });
  }

  return makeResult({ match: null, source: "fallback", candidates: rawCandidates, modality: publicBiddingModality, type: publicBiddingType, pncpControlNumber, pncpVisibleTitle, disputeMode, priceRegistration, buyerName, buyerUnit, location, proposalStartAt, proposalEndAt, estimatedValue });
}

export function resolvePublicBiddingIdentityFromAnalysis(input: {
  editalNumber?: string | null;
  sourceReferences?: unknown;
  publicBiddingLabel?: string | null;
  publicBiddingNumber?: string | null;
  publicBiddingYear?: string | null;
  publicBiddingModality?: string | null;
  publicBiddingType?: string | null;
  publicBiddingIdentitySource?: string | null;
  publicBiddingIdentityConfidence?: string | null;
  pncpControlNumber?: string | null;
  pncpVisibleTitle?: string | null;
  pncpDisputeMode?: string | null;
  pncpPriceRegistration?: boolean | null;
  pncpBuyerName?: string | null;
  pncpBuyerUnit?: string | null;
  pncpLocation?: string | null;
  pncpProposalStartAt?: string | Date | null;
  pncpProposalEndAt?: string | Date | null;
  pncpEstimatedValue?: unknown;
}) {
  if (input.publicBiddingLabel && input.publicBiddingIdentityConfidence !== "low") {
    return {
      publicBiddingLabel: input.publicBiddingLabel,
      publicBiddingNumber: input.publicBiddingNumber ?? null,
      publicBiddingYear: input.publicBiddingYear ?? null,
      publicBiddingModality: input.publicBiddingModality ?? null,
      publicBiddingType: input.publicBiddingType ?? input.publicBiddingModality ?? null,
      pncpControlNumber: input.pncpControlNumber ?? null,
      pncpVisibleTitle: input.pncpVisibleTitle ?? null,
      disputeMode: input.pncpDisputeMode ?? null,
      priceRegistration: input.pncpPriceRegistration ?? null,
      buyerName: input.pncpBuyerName ?? null,
      buyerUnit: input.pncpBuyerUnit ?? null,
      location: input.pncpLocation ?? null,
      proposalStartAt: input.pncpProposalStartAt ? String(input.pncpProposalStartAt) : null,
      proposalEndAt: input.pncpProposalEndAt ? String(input.pncpProposalEndAt) : null,
      estimatedValue: parseNumber(input.pncpEstimatedValue),
      source: (input.publicBiddingIdentitySource as PublicBiddingIdentitySource) || "manual",
      confidence: (input.publicBiddingIdentityConfidence as PublicBiddingIdentityConfidence) || "medium",
      rawCandidates: [],
      publicLabel: input.publicBiddingLabel,
      publicNumber: input.publicBiddingNumber ?? null,
      publicYear: input.publicBiddingYear ?? null,
      modality: input.publicBiddingType ?? input.publicBiddingModality ?? null
    };
  }

  return resolvePublicBiddingIdentity({
    title: input.editalNumber,
    sourceReferences: input.sourceReferences,
    pncpControlNumber: input.pncpControlNumber,
    pncpVisibleTitle: input.pncpVisibleTitle,
    modalidadeNome: input.publicBiddingModality,
    modoDisputaNome: input.pncpDisputeMode,
    priceRegistration: input.pncpPriceRegistration,
    buyerName: input.pncpBuyerName,
    buyerUnit: input.pncpBuyerUnit,
    location: input.pncpLocation,
    proposalStartAt: input.pncpProposalStartAt ? String(input.pncpProposalStartAt) : null,
    proposalEndAt: input.pncpProposalEndAt ? String(input.pncpProposalEndAt) : null,
    estimatedValue: input.pncpEstimatedValue
  });
}

export function formatPublicBiddingDisplay(identity: PublicBiddingIdentity) {
  if (identity.publicBiddingLabel) return identity.publicBiddingLabel;
  if (identity.publicBiddingType) return `${identity.publicBiddingType}: número não identificado`;
  if (identity.publicBiddingModality) return `${identity.publicBiddingModality}: número não identificado`;
  return "Número público não identificado";
}
