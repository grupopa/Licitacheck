// Funções puras do radar — sem JSX, sem hooks

import type {
  AnalysisPipelineStatus,
  FilterMode,
  ImportExperienceStage,
  OpportunityConfidence,
  OpportunityItemDataQuality,
  OpportunityProcessingStage,
  OpportunityRiskLevel,
  OpportunitySource,
  PersistedRadarResponseCache,
  PersistedRadarSearchState,
  PortalEnrichmentStatus,
  RadarOpportunity,
  RadarPreferences,
  RadarQuickPreset,
  RadarSearchResponse,
  RadarSearchSnapshot,
  RadarSortOption,
} from "./radar-types";

import {
  RADAR_DEFAULT_DAYS_BACK,
  RADAR_SEARCH_CACHE_TTL_MS,
  RADAR_SEARCH_PAGE_SIZE,
  importExperienceSteps,
} from "./radar-types";

// ── Validação / normalização ──

export function isFilterMode(value: unknown): value is FilterMode {
  return (
    value === "estado" ||
    value === "cidade" ||
    value === "modalidade" ||
    value === "top50" ||
    value === "favoritos" ||
    value === "preferencias"
  );
}

function readStoredString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function readStoredStringArray(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export function normalizeStoredRadarSearchState(value: unknown): PersistedRadarSearchState | null {
  if (!value || typeof value !== "object") return null;

  const data = value as Record<string, unknown>;
  const filterMode = isFilterMode(data.filterMode) ? data.filterMode : "estado";
  const page = Number(data.page);

  return {
    filterMode,
    page: Number.isFinite(page) && page > 0 ? Math.floor(page) : 1,
    query: readStoredString(data.query).trim(),
    uf: readStoredString(data.uf).trim().toUpperCase(),
    city: readStoredString(data.city).trim(),
    modality: readStoredString(data.modality).trim(),
    daysBack: readStoredString(data.daysBack).trim() || String(RADAR_DEFAULT_DAYS_BACK),
    codigoModoDisputa: readStoredString(data.codigoModoDisputa).trim(),
    cnpj: readStoredString(data.cnpj).trim(),
    codigoUnidadeAdministrativa: readStoredString(data.codigoUnidadeAdministrativa).trim(),
    idUsuario: readStoredString(data.idUsuario).trim(),
    somenteAbertas: typeof data.somenteAbertas === "boolean" ? data.somenteAbertas : true,
    ufs: readStoredStringArray(data.ufs).map((item) => item.trim().toUpperCase()).filter(Boolean),
    modalities: readStoredStringArray(data.modalities).map((item) => item.trim()).filter(Boolean),
  };
}

export function createRadarSearchCacheKey(
  mode: FilterMode,
  snapshot: RadarSearchSnapshot,
  selectedPage: number
) {
  return JSON.stringify({
    mode,
    page: selectedPage,
    pageSize: mode === "top50" ? 50 : RADAR_SEARCH_PAGE_SIZE,
    query: snapshot.query,
    uf: snapshot.uf,
    city: snapshot.city,
    modality: snapshot.modality,
    daysBack: snapshot.daysBack,
    codigoModoDisputa: snapshot.codigoModoDisputa,
    cnpj: snapshot.cnpj,
    codigoUnidadeAdministrativa: snapshot.codigoUnidadeAdministrativa,
    idUsuario: snapshot.idUsuario,
    somenteAbertas: snapshot.somenteAbertas,
    ufs: snapshot.ufs,
    modalities: snapshot.modalities,
  });
}

export function normalizeStoredRadarResponseCache(value: unknown): PersistedRadarResponseCache | null {
  if (!value || typeof value !== "object") return null;

  const data = value as Record<string, unknown>;
  const response = data.response as RadarSearchResponse | undefined;

  if (
    typeof data.searchKey !== "string" ||
    typeof data.savedAt !== "string" ||
    !response ||
    !Array.isArray(response.items) ||
    typeof response.total !== "number"
  ) {
    return null;
  }

  return { searchKey: data.searchKey, savedAt: data.savedAt, response };
}

export function isFreshRadarResponseCache(cache: PersistedRadarResponseCache, now = Date.now()) {
  const savedAt = new Date(cache.savedAt).getTime();
  return Number.isFinite(savedAt) && now - savedAt <= RADAR_SEARCH_CACHE_TTL_MS;
}

export function normalizeRadarPreferences(input?: Partial<RadarPreferences> | null): RadarPreferences {
  const rawUfs = Array.isArray(input?.ufs) ? input.ufs : [];
  const rawModalities = Array.isArray(input?.modalities) ? input.modalities : [];
  const normalizedDaysBack = Number(input?.daysBack);
  const maxKeywordsLength = 600;

  return {
    keywords:
      typeof input?.keywords === "string"
        ? input.keywords.trim().slice(0, maxKeywordsLength)
        : "",
    ufs: rawUfs
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.trim().toUpperCase())
      .filter((value) => /^[A-Z]{2}$/.test(value))
      .slice(0, 27),
    modalities: rawModalities
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.trim())
      .filter((value) => value.length >= 2 && value.length <= 120)
      .slice(0, 20),
    city:
      typeof input?.city === "string"
        ? input.city.trim().slice(0, 120)
        : "",
    daysBack:
      Number.isFinite(normalizedDaysBack) && normalizedDaysBack >= 1 && normalizedDaysBack <= 365
        ? Math.trunc(normalizedDaysBack)
        : RADAR_DEFAULT_DAYS_BACK,
  };
}

export function dedupeRadarOpportunities(items: RadarOpportunity[]) {
  const seen = new Set<string>();
  const deduped: RadarOpportunity[] = [];

  for (const item of items) {
    const key = item.numeroControlePncp.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  return deduped;
}

export function normalizeCityText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

// ── Ordenação ──

export function getOptionalTimestamp(value: string | null) {
  if (!value) return null;
  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

export function getReferenceTimestamp(item: RadarOpportunity) {
  return (
    getOptionalTimestamp(item.publishedAt) ??
    getOptionalTimestamp(item.openingAt) ??
    Number.MIN_SAFE_INTEGER
  );
}

function compareNullableNumbersAsc(left: number | null, right: number | null) {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return left - right;
}

function compareNullableNumbersDesc(left: number | null, right: number | null) {
  if (left == null && right == null) return 0;
  if (left == null) return 1;
  if (right == null) return -1;
  return right - left;
}

function classifyOpeningBucket(value: number | null, referenceTimestamp: number) {
  if (value == null) return 2;
  if (value >= referenceTimestamp) return 0;
  return 1;
}

function compareUpcomingOpeningsAsc(
  left: number | null,
  right: number | null,
  referenceTimestamp: number
) {
  const leftBucket = classifyOpeningBucket(left, referenceTimestamp);
  const rightBucket = classifyOpeningBucket(right, referenceTimestamp);

  if (leftBucket !== rightBucket) return leftBucket - rightBucket;
  if (leftBucket === 0 && left != null && right != null) return left - right;
  if (leftBucket === 1 && left != null && right != null) return right - left;
  return 0;
}

function rankDecisionAction(value: RadarOpportunity["decisionAction"]) {
  if (value === "PRIORIZAR") return 3;
  if (value === "ANALISAR") return 2;
  if (value === "MONITORAR") return 1;
  return 0;
}

export function rotateRadarItems(items: RadarOpportunity[], offsetSeed: number) {
  if (items.length <= 1) return items;
  const offset = Math.abs(Math.trunc(offsetSeed)) % items.length;
  if (offset === 0) return items;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

export function sortRadarItems(
  items: RadarOpportunity[],
  sortBy: RadarSortOption,
  keepApiOrderForRelevance = false
) {
  const sorted = [...items];

  if (sortBy === "relevance" && keepApiOrderForRelevance) return sorted;

  sorted.sort((left, right) => {
    const leftReference = getReferenceTimestamp(left);
    const rightReference = getReferenceTimestamp(right);

    if (sortBy === "relevance" || sortBy === "recent") return rightReference - leftReference;
    if (sortBy === "oldest") return leftReference - rightReference;

    if (sortBy === "profile_fit") {
      const byFit = compareNullableNumbersDesc(left.profileFitScore ?? null, right.profileFitScore ?? null);
      if (byFit !== 0) return byFit;
      const byDistance = compareNullableNumbersAsc(left.distanceFromReferenceKm ?? null, right.distanceFromReferenceKm ?? null);
      if (byDistance !== 0) return byDistance;
      return rightReference - leftReference;
    }

    if (sortBy === "decision_confidence") {
      const byConfidence = compareNullableNumbersDesc(left.decisionConfidence ?? null, right.decisionConfidence ?? null);
      if (byConfidence !== 0) return byConfidence;
      const byActionRank = rankDecisionAction(right.decisionAction ?? null) - rankDecisionAction(left.decisionAction ?? null);
      if (byActionRank !== 0) return byActionRank;
      const byFit = compareNullableNumbersDesc(left.profileFitScore ?? null, right.profileFitScore ?? null);
      if (byFit !== 0) return byFit;
      return rightReference - leftReference;
    }

    if (sortBy === "nearest") return compareNullableNumbersAsc(left.distanceFromReferenceKm ?? null, right.distanceFromReferenceKm ?? null);
    if (sortBy === "opening_soon") return compareUpcomingOpeningsAsc(getOptionalTimestamp(left.openingAt), getOptionalTimestamp(right.openingAt), Date.now());
    if (sortBy === "opening_late") return compareNullableNumbersDesc(getOptionalTimestamp(left.openingAt), getOptionalTimestamp(right.openingAt));
    if (sortBy === "highest_value") return compareNullableNumbersDesc(left.estimatedValue, right.estimatedValue);
    if (sortBy === "lowest_value") return compareNullableNumbersAsc(left.estimatedValue, right.estimatedValue);

    const byAgency = left.agency.localeCompare(right.agency, "pt-BR");
    if (byAgency !== 0) return byAgency;
    return rightReference - leftReference;
  });

  return sorted;
}

// ── Risco e status ──

export function computeOpportunityRiskSignal(item: RadarOpportunity): {
  level: OpportunityRiskLevel;
  reason: string;
} {
  const now = Date.now();
  const openingTimestamp = getOptionalTimestamp(item.openingAt);
  const closingTimestamp = getOptionalTimestamp(item.closingAt);
  const activeWindowTimestamp = closingTimestamp ?? openingTimestamp;

  if (activeWindowTimestamp == null) return { level: "MEDIO", reason: "Prazo sem data consolidada" };

  const diffInDays = (activeWindowTimestamp - now) / (1000 * 60 * 60 * 24);

  if (diffInDays < 0) return { level: "ALTO", reason: "Janela possivelmente encerrada" };
  if (diffInDays <= 2) return { level: "ALTO", reason: "Janela critica (ate 2 dias)" };
  if (diffInDays <= 7) return { level: "MEDIO", reason: "Janela curta (ate 7 dias)" };
  return { level: "BAIXO", reason: "Janela operacional saudavel" };
}

export type RadarCommercialDecisionLabel = "PARTICIPAR" | "ANALISAR" | "DESCARTAR";

export type RadarOpportunityCardPresentation = {
  opportunityTypeLabel: string;
  sourceLabel: string;
  shortObject: string;
  estimatedValue: number | null;
  locationLabel: string;
  deadlineLabel: string;
  decisionLabel: RadarCommercialDecisionLabel;
  decisionReason: string;
  adherenceScore: number | null;
  riskLevel: "baixo" | "medio" | "alto";
  commercialTags: string[];
  hiddenCommercialTags: string[];
  shortWarning: string;
  primaryActionLabel: string;
  secondaryActionLabel: string;
  decisionTooltip: string;
  riskTooltip: string;
  sourceTooltip: string;
  missingValidationTooltip: string;
};

const commercialTagRules: Array<{ label: string; pattern: RegExp }> = [
  { label: "SaaS", pattern: /\bsaas\b|software as a service|nuvem|cloud/i },
  { label: "Software", pattern: /software|sistema|plataforma|aplicativo|licen[cç]a|microsoft|zoom|smartsheet|adobe|autodesk|oracle|sap/i },
  { label: "Licença", pattern: /licen[cç]a|assinatura|subscri[cç][aã]o/i },
  { label: "Hardware", pattern: /notebook|computador|desktop|servidor|monitor|impressora|tablet|switch|roteador|scanner|equipamento/i },
  { label: "Serviços técnicos", pattern: /servi[cç]o t[eé]cnico|assist[eê]ncia t[eé]cnica|manuten[cç][aã]o|implanta[cç][aã]o|integra[cç][aã]o|consultoria/i },
  { label: "Suporte mensal", pattern: /suporte|help desk|atendimento|mensal|continuad[ao]/i },
  { label: "Instalação", pattern: /instala[cç][aã]o|implanta[cç][aã]o|configura[cç][aã]o/i },
  { label: "Exige atestado", pattern: /atestado|capacidade t[eé]cnica|qualifica[cç][aã]o t[eé]cnica|comprova[cç][aã]o t[eé]cnica/i },
  { label: "Marca específica", pattern: /marca|modelo|fabricante|exclusiv[ao]|original|genu[ií]n[ao]|smartsheet|zoom|microsoft|autodesk|adobe/i },
  { label: "SRP", pattern: /\bsrp\b|sistema de registro de pre[cç]os|registro de pre[cç]os/i }
];

function normalizeTextForMatch(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function stripProcurementPreamble(value: string) {
  return value
    .replace(/^\s*(contrata[cç][aã]o|registro de pre[cç]os|aquisi[cç][aã]o|presta[cç][aã]o)\s+(de\s+)?(empresa\s+especializada\s+)?(para\s+)?/i, "")
    .replace(/^\s*(eventual\s+e\s+futura\s+|futura\s+e\s+eventual\s+|eventual\s+)?/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateAtWord(value: string, maxLength: number) {
  const trimmed = value.trim();
  if (trimmed.length <= maxLength) return trimmed;
  const slice = trimmed.slice(0, maxLength - 1);
  const lastSpace = slice.lastIndexOf(" ");
  return `${slice.slice(0, lastSpace > 48 ? lastSpace : maxLength - 1).trimEnd()}...`;
}

function toTitleCase(value: string) {
  return value
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function resolveOpportunityTypeLabel(item: RadarOpportunity) {
  const raw = `${item.publicBiddingModality ?? ""} ${item.modality ?? ""} ${item.publicBiddingLabel ?? ""} ${item.publicBiddingType ?? ""}`;
  const normalized = normalizeTextForMatch(raw);

  if (/pregao/.test(normalized)) return "Pregão Eletrônico";
  if (/dispensa/.test(normalized)) return "Dispensa Eletrônica";
  if (/concorrencia/.test(normalized)) return "Concorrência";
  if (/credenciamento/.test(normalized)) return "Credenciamento";
  if (/registro de precos|srp/.test(normalized)) return "Registro de Preços";

  const fallback = (item.publicBiddingModality ?? item.modality ?? "").trim();
  return fallback ? toTitleCase(fallback) : "Tipo não identificado";
}

function resolveSourceLabel(item: RadarOpportunity) {
  const rawPortal = (item.portalSourceName ?? item.externalPortalName ?? "").trim();
  const normalizedPortal = normalizeTextForMatch(rawPortal);

  if (/comprasgov|comprasnet/.test(normalizedPortal)) return "ComprasGov";
  if (/\bbll\b|bolsa de licitacoes/.test(normalizedPortal)) return "BLL";
  if (/\bbnc\b|bolsa nacional/.test(normalizedPortal)) return "BNC";
  if (/compras ?mg|minas gerais/.test(normalizedPortal)) return "ComprasMG";
  if (/licitanet/.test(normalizedPortal)) return "Licitanet";
  if (rawPortal) return truncateAtWord(rawPortal, 18);

  const sourceLabels: Record<OpportunitySource, string> = {
    PNCP: "PNCP",
    DOU: "DOU",
    DOE_SP: "DOE SP",
    DOE_MG: "ComprasMG",
    LICITANET: "Licitanet",
    PORTAL: "Outro portal"
  };

  return sourceLabels[item.source] ?? "Portal não identificado";
}

function buildShortObject(item: RadarOpportunity) {
  const source = (item.objectSummary || item.pncpVisibleTitle || item.caseName || "").trim();
  if (!source) return "Objeto não informado";

  const cleaned = stripProcurementPreamble(source);
  const normalized = normalizeTextForMatch(cleaned);
  const period = cleaned.match(/(?:por|pelo per[ií]odo de)\s+(\d{1,2})\s+mes(?:es)?/i)?.[1];
  const licenseSubject = cleaned.match(/licen[cç]as?\s+(?:de\s+uso\s+)?(?:da\s+plataforma\s+|do\s+software\s+)?([A-Za-z0-9+_.-]{2,}(?:\s+[A-Za-z0-9+_.-]{2,}){0,2})/i);

  if (licenseSubject) {
    const base = `Licenças ${licenseSubject[1].trim()}`;
    const suffix = normalized.includes("saas") ? " — SaaS" : " — software";
    return period ? `${base}${suffix} por ${period} meses` : `${base}${suffix}`;
  }

  return truncateAtWord(cleaned, 118);
}

function getAdherenceScore(item: RadarOpportunity) {
  const candidates = [item.profileFitScore, item.aiRelevanceScore, item.decisionConfidence != null ? item.decisionConfidence * 100 : null];
  const score = candidates.find((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (score == null) return null;
  const normalized = score > 0 && score <= 1 ? score * 100 : score;
  return Math.max(0, Math.min(100, Math.round(normalized)));
}

function buildDeadlinePresentation(item: RadarOpportunity) {
  const dateValue = item.closingAt ?? item.openingAt ?? null;
  if (!dateValue) return { label: "Prazo não identificado", isClosed: false, isShort: false };

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return { label: "Prazo não identificado", isClosed: false, isShort: false };

  const diffMs = date.getTime() - Date.now();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  if (diffMs < 0) {
    return {
      label: "Prazo encerrado — validar reabertura",
      isClosed: true,
      isShort: false
    };
  }

  if (diffDays <= 0) return { label: "Fecha hoje", isClosed: false, isShort: true };
  if (diffDays === 1) return { label: "Fecha amanhã", isClosed: false, isShort: true };
  if (diffDays <= 7) return { label: `Fecha em ${diffDays} dias`, isClosed: false, isShort: true };

  return { label: `Fecha em ${diffDays} dias`, isClosed: false, isShort: false };
}

function resolveCommercialRisk(riskLevel: OpportunityRiskLevel) {
  if (riskLevel === "BAIXO") return "baixo";
  if (riskLevel === "MEDIO") return "medio";
  return "alto";
}

function resolveDecision(input: {
  item: RadarOpportunity;
  adherenceScore: number | null;
  riskLevel: OpportunityRiskLevel;
  deadlineClosed: boolean;
}) {
  const { item, adherenceScore, riskLevel, deadlineClosed } = input;
  const lowFit = adherenceScore != null && adherenceScore < 45;

  if (deadlineClosed && lowFit) return "DESCARTAR" satisfies RadarCommercialDecisionLabel;
  if (item.decisionAction === "MONITORAR" && lowFit) return "DESCARTAR" satisfies RadarCommercialDecisionLabel;
  if (riskLevel === "ALTO") return "ANALISAR" satisfies RadarCommercialDecisionLabel;
  if (item.decisionAction === "PRIORIZAR") return "PARTICIPAR" satisfies RadarCommercialDecisionLabel;
  if (adherenceScore != null && adherenceScore >= 82) return "PARTICIPAR" satisfies RadarCommercialDecisionLabel;
  if (adherenceScore != null && adherenceScore < 35) return "DESCARTAR" satisfies RadarCommercialDecisionLabel;
  return "ANALISAR" satisfies RadarCommercialDecisionLabel;
}

function buildDecisionReason(input: {
  decisionLabel: RadarCommercialDecisionLabel;
  adherenceScore: number | null;
  riskLevel: "baixo" | "medio" | "alto";
  deadlineShort: boolean;
  deadlineClosed: boolean;
}) {
  const adherence = input.adherenceScore == null ? "Aderência pendente" : `${input.adherenceScore}% aderente`;
  const riskLabel = input.riskLevel === "medio" ? "médio" : input.riskLevel;
  const risk = `Risco ${riskLabel}`;

  if (input.decisionLabel === "DESCARTAR") {
    if (input.deadlineClosed) return `${adherence} • Prazo encerrado`;
    return `${adherence} • ${risk}`;
  }

  if (input.deadlineShort) return `${adherence} • ${risk} • Prazo curto`;
  return `${adherence} • ${risk}`;
}

function buildCommercialTags(input: {
  item: RadarOpportunity;
  riskLevel: "baixo" | "medio" | "alto";
  deadlineShort: boolean;
  deadlineClosed: boolean;
}) {
  const { item } = input;
  const text = `${item.objectSummary} ${item.caseName} ${item.modality ?? ""} ${item.publicBiddingLabel ?? ""}`;
  const tags = new Set<string>();

  for (const rule of commercialTagRules) {
    if (rule.pattern.test(text)) {
      tags.add(rule.label);
    }
  }

  if (input.deadlineClosed) tags.add("Prazo encerrado");
  else if (input.deadlineShort) tags.add("Prazo curto");

  if (input.riskLevel === "baixo") tags.add("Baixo risco");
  if (input.riskLevel === "medio") tags.add("Risco médio");
  if (input.riskLevel === "alto") tags.add("Risco alto");

  if (typeof item.estimatedValue === "number" && Number.isFinite(item.estimatedValue)) {
    if (item.estimatedValue < 50_000) tags.add("Ticket baixo");
    else if (item.estimatedValue < 500_000) tags.add("Ticket médio");
    else tags.add("Ticket alto");
  }

  if (tags.size === 0) {
    tags.add("Validar aderência");
  }

  const ordered = Array.from(tags);
  return {
    visible: ordered.slice(0, 5),
    hidden: ordered.slice(5)
  };
}

function buildShortWarning(input: {
  item: RadarOpportunity;
  decisionLabel: RadarCommercialDecisionLabel;
  riskReason: string;
  deadlineShort: boolean;
  deadlineClosed: boolean;
}) {
  const text = `${input.item.objectSummary} ${input.item.caseName}`;

  if (input.deadlineClosed) return "Prazo encerrado: verificar reabertura.";
  if (input.deadlineShort) return "Prazo curto: priorizar análise hoje.";
  if (/atestado|capacidade t[eé]cnica|qualifica[cç][aã]o t[eé]cnica/i.test(text)) return "Exige atestado técnico compatível.";
  if (/marca|fabricante|modelo|exclusiv[ao]|original|genu[ií]n[ao]/i.test(text)) return "Validar marca aceita e suporte exigido.";
  if (/suporte|manuten[cç][aã]o|continuad[ao]/i.test(text)) return "Objeto aderente, mas exige operação contínua.";
  if (input.item.estimatedValue != null && input.item.estimatedValue > 0 && input.item.estimatedValue < 30_000) {
    return "Ticket baixo: validar esforço operacional.";
  }
  if (input.decisionLabel === "PARTICIPAR") return "Boa candidata para análise comercial.";
  return input.riskReason || "Validar requisitos antes de avançar.";
}

export function buildRadarOpportunityCardPresentation(item: RadarOpportunity): RadarOpportunityCardPresentation {
  const riskSignal = computeOpportunityRiskSignal(item);
  const deadline = buildDeadlinePresentation(item);
  const adherenceScore = getAdherenceScore(item);
  const riskLevel = resolveCommercialRisk(riskSignal.level);
  const decisionLabel = resolveDecision({
    item,
    adherenceScore,
    riskLevel: riskSignal.level,
    deadlineClosed: deadline.isClosed
  });
  const tags = buildCommercialTags({
    item,
    riskLevel,
    deadlineShort: deadline.isShort,
    deadlineClosed: deadline.isClosed
  });
  const decisionReason = buildDecisionReason({
    decisionLabel,
    adherenceScore,
    riskLevel,
    deadlineShort: deadline.isShort,
    deadlineClosed: deadline.isClosed
  });
  const shortWarning = buildShortWarning({
    item,
    decisionLabel,
    riskReason: riskSignal.reason,
    deadlineShort: deadline.isShort,
    deadlineClosed: deadline.isClosed
  });

  return {
    opportunityTypeLabel: resolveOpportunityTypeLabel(item),
    sourceLabel: resolveSourceLabel(item),
    shortObject: buildShortObject(item),
    estimatedValue: item.estimatedValue,
    locationLabel: formatLocation(item.city, item.uf).replace("Sem local", "Local não informado"),
    deadlineLabel: deadline.label,
    decisionLabel,
    decisionReason,
    adherenceScore,
    riskLevel,
    commercialTags: tags.visible,
    hiddenCommercialTags: tags.hidden,
    shortWarning,
    primaryActionLabel: pipelinePrimaryActionLabel(item.analysisStatus),
    secondaryActionLabel: "Ver detalhes",
    decisionTooltip: [
      adherenceScore == null ? "Aderência ainda pendente." : `Aderência calculada em ${adherenceScore}% pelo perfil e sinais disponíveis.`,
      `Risco ${riskLevel}: ${riskSignal.reason}.`,
      item.decisionReasons?.[0] ?? item.profileFitReasons?.[0] ?? item.aiRelevanceJustification ?? "Validação completa disponível na análise do edital."
    ].join(" "),
    riskTooltip: riskSignal.reason,
    sourceTooltip: item.portalSourceName ?? item.externalPortalName ?? formatOpportunitySource(item.source),
    missingValidationTooltip: "Validar requisitos técnicos, habilitação, marca aceita, anexos e prazo diretamente no edital."
  };
}

function pipelinePrimaryActionLabel(status: AnalysisPipelineStatus | undefined) {
  if (status === "ANALYZED") return "Ver análise";
  if (status === "PROCESSING") return "Em análise...";
  return "Analisar edital";
}

export function resolveOpportunityCardStatus(
  item: RadarOpportunity,
  riskLevel: OpportunityRiskLevel
): {
  label: "Boa oportunidade" | "Vale analisar" | "Risco alto";
  tone: "success" | "warning" | "danger";
} {
  if (riskLevel === "ALTO") return { label: "Risco alto", tone: "danger" };

  const fitScore =
    typeof item.profileFitScore === "number" && Number.isFinite(item.profileFitScore)
      ? item.profileFitScore
      : null;
  const decisionConfidence =
    typeof item.decisionConfidence === "number" && Number.isFinite(item.decisionConfidence)
      ? item.decisionConfidence
      : null;

  if (
    item.decisionAction === "PRIORIZAR" ||
    (fitScore != null && fitScore >= 65) ||
    (decisionConfidence != null && decisionConfidence >= 0.75 && item.decisionAction !== "MONITORAR")
  ) {
    return { label: "Boa oportunidade", tone: "success" };
  }

  return { label: "Vale analisar", tone: "warning" };
}

export function matchQuickPreset(item: RadarOpportunity, preset: RadarQuickPreset) {
  if (preset === "all") return true;
  if (preset === "prioritize_ai") return resolveOpportunityCardStatus(item, computeOpportunityRiskSignal(item).level).label === "Boa oportunidade";
  if (preset === "analyze_ai") return resolveOpportunityCardStatus(item, computeOpportunityRiskSignal(item).level).label === "Vale analisar";
  if (preset === "risk_ai") return resolveOpportunityCardStatus(item, computeOpportunityRiskSignal(item).level).label === "Risco alto";
  if (preset === "high_confidence_ai") return typeof item.decisionConfidence === "number" && Number.isFinite(item.decisionConfidence) && item.decisionConfidence >= 0.75;
  if (preset === "high_value") return typeof item.estimatedValue === "number" && item.estimatedValue >= 500_000;
  if (preset === "without_value") return item.estimatedValue == null || item.estimatedValue <= 0;

  const now = Date.now();
  const activeWindowTimestamp = getOptionalTimestamp(item.closingAt) ?? getOptionalTimestamp(item.openingAt);
  if (activeWindowTimestamp == null) return false;
  const diffMs = activeWindowTimestamp - now;
  if (preset === "open") return diffMs >= 0;
  if (preset === "critical") return diffMs >= 0 && diffMs <= 1000 * 60 * 60 * 48;
  return true;
}

export function defaultOpportunityInsight(
  item: RadarOpportunity,
  status: "Boa oportunidade" | "Vale analisar" | "Risco alto"
) {
  if (status === "Risco alto") return "Prazo ou condição merece atenção antes de avançar";
  if (/registro de pre[cç]o/i.test(`${item.objectSummary} ${item.caseName}`)) return "Registro de preço pode aumentar concorrência";
  if (/crea|respons[aá]vel t[eé]cnico|qualifica[cç][aã]o t[eé]cnica/i.test(`${item.objectSummary} ${item.caseName}`)) return "Exigência técnica merece revisão";
  return "Objeto pode estar alinhado com sua atuação";
}

// ── Formatação ──

export function shouldPreserveApiRelevanceOrder(ai: RadarSearchResponse["ai"]) {
  if (!ai) return false;
  if (ai.rerank) return true;
  return ai.orchestration?.strategy === "fit-personalized" || ai.orchestration?.strategy === "hybrid-ai-fit";
}

export function summarizeRadarAiFeedback(ai: RadarSearchResponse["ai"]) {
  if (!ai) return { summary: null, signals: [] };

  const summaryParts: string[] = [];
  const signals: string[] = [];

  if (ai.interpretation) {
    const filters: string[] = [];
    if (ai.interpretation.uf) filters.push(`UF ${ai.interpretation.uf}`);
    if (ai.interpretation.city) filters.push(`cidade ${ai.interpretation.city}`);
    if (ai.interpretation.modality) filters.push(`modalidade ${ai.interpretation.modality}`);
    if (ai.interpretation.queryTerms) filters.push(`termos "${ai.interpretation.queryTerms}"`);
    if (filters.length > 0) {
      const sourceLabel = ai.interpretation.source === "ai" ? "Busca interpretada por IA" : "Busca interpretada por regras";
      summaryParts.push(`${sourceLabel}: ${filters.join(", ")}.`);
    }
    if (typeof ai.interpretation.confidence === "number") {
      signals.push(`Confianca da interpretacao: ${Math.round(Math.max(0, Math.min(1, ai.interpretation.confidence)) * 100)}%.`);
    }
    if (ai.interpretation.rationale) signals.push(ai.interpretation.rationale);
  }

  if (ai.rerank) {
    summaryParts.push(ai.rerank.source === "ai" ? "Resultados reordenados por relevancia com IA." : "Resultados reordenados por relevancia (motor local).");
    if (typeof ai.rerank.coverage === "number") signals.push(`Cobertura do rerank: ${Math.round(Math.max(0, Math.min(1, ai.rerank.coverage)) * 100)}% dos itens.`);
    for (const signal of ai.rerank.topSignals.slice(0, 3)) {
      if (signal.trim().length > 0) signals.push(signal.trim());
    }
  }

  if (ai.orchestration) {
    const strategyLabel =
      ai.orchestration.strategy === "hybrid-ai-fit" ? "Orquestracao hibrida (IA + perfil)"
      : ai.orchestration.strategy === "rerank-focused" ? "Orquestracao com foco em relevancia"
      : ai.orchestration.strategy === "fit-personalized" ? "Orquestracao por fit do perfil"
      : "Orquestracao basica";
    summaryParts.push(`${strategyLabel}.`);
    if (typeof ai.orchestration.averageConfidence === "number") {
      signals.push(`Confianca media das recomendacoes: ${Math.round(Math.max(0, Math.min(1, ai.orchestration.averageConfidence)) * 100)}%.`);
    }
    signals.push(`Acoes sugeridas: priorizar ${ai.orchestration.actionDistribution.PRIORIZAR}, analisar ${ai.orchestration.actionDistribution.ANALISAR}, monitorar ${ai.orchestration.actionDistribution.MONITORAR}.`);
    if (ai.orchestration.decisionModel) signals.push(`Modelo de decisao: ${ai.orchestration.decisionModel}.`);
    if (ai.orchestration.historyEnabled) {
      const sample = typeof ai.orchestration.historySampleSize === "number" ? ai.orchestration.historySampleSize : null;
      signals.push(sample != null ? `Historico do cliente aplicado (${sample} eventos analisados).` : "Historico do cliente aplicado na decisao.");
    }
    if (ai.orchestration.layerAverages) {
      const layer = ai.orchestration.layerAverages;
      signals.push(`Camadas medias: fit ${Math.round(layer.fit * 100)}%, IA ${Math.round(layer.ai * 100)}%, historico ${Math.round(layer.history * 100)}%.`);
    }
  }

  return { summary: summaryParts.length > 0 ? summaryParts.join(" ") : null, signals };
}

export function getFilterModeLabel(mode: FilterMode) {
  if (mode === "estado") return "Por estado";
  if (mode === "cidade") return "Por cidade";
  if (mode === "modalidade") return "Por modalidade";
  if (mode === "top50") return "Top 50";
  if (mode === "favoritos") return "Favoritos";
  return "Minhas preferencias";
}

export function formatOpportunitySource(source: OpportunitySource) {
  const labels: Record<OpportunitySource, string> = {
    PNCP: "PNCP", DOU: "DOU", DOE_SP: "DOE SP", DOE_MG: "DOE MG", LICITANET: "Licitanet", PORTAL: "Portal"
  };
  return labels[source] ?? "Fonte";
}

export function formatOpportunityConfidence(confidence: OpportunityConfidence) {
  const labels: Record<OpportunityConfidence, string> = {
    HIGH: "Alta confiança", MEDIUM: "Média confiança", LOW: "Baixa confiança"
  };
  return labels[confidence] ?? "Confiança";
}

export function resolveConfidenceTone(confidence: OpportunityConfidence): "success" | "warning" | "danger" {
  if (confidence === "LOW") return "danger";
  if (confidence === "MEDIUM") return "warning";
  return "success";
}

export function formatEditalAvailability(value: boolean) {
  return value ? "Edital disponível" : "Edital não encontrado";
}

export function formatPortalEnrichmentStatus(status: PortalEnrichmentStatus | null | undefined) {
  const labels: Record<PortalEnrichmentStatus, string> = {
    NONE: "Dados apenas do PNCP",
    PENDING: "Enriquecendo dados do portal",
    ENRICHED: "Dados enriquecidos pelo portal",
    CANDIDATE: "Possível correspondência no portal",
    FAILED: "Enriquecimento do portal falhou",
    DISABLED: "Portal exige acesso manual/captcha"
  };
  return labels[status ?? "NONE"];
}

export function resolvePortalStatusTone(status: PortalEnrichmentStatus | null | undefined): "neutral" | "success" | "warning" | "danger" {
  if (status === "ENRICHED") return "success";
  if (status === "PENDING" || status === "CANDIDATE" || status === "DISABLED") return "warning";
  if (status === "FAILED") return "danger";
  return "neutral";
}

export function formatProcessingStage(
  stage: OpportunityProcessingStage,
  portalStatus: PortalEnrichmentStatus | null | undefined,
  analysisStatus: string | null | undefined
) {
  if (analysisStatus === "ANALYZED") return "Analisado";
  if (analysisStatus === "PROCESSING") return "Analisando...";
  if (stage === "ANALYZED") return "Processado";
  if (stage === "ENRICHED") return "Enriquecido";
  if (stage === "ENRICHING") return "Enriquecendo...";
  if (portalStatus === "ENRICHED") return "Portal enriquecido";
  return "Básico";
}

export function resolveProcessingStageTone(
  stage: OpportunityProcessingStage,
  portalStatus: PortalEnrichmentStatus | null | undefined,
  analysisStatus: string | null | undefined
): "neutral" | "success" | "warning" | "danger" {
  if (analysisStatus === "ANALYZED" || stage === "ANALYZED" || stage === "ENRICHED" || portalStatus === "ENRICHED") return "success";
  if (analysisStatus === "PROCESSING" || stage === "ENRICHING") return "warning";
  return "neutral";
}

export function formatDistanceKm(value: number) {
  if (!Number.isFinite(value) || value < 0) return "";
  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: value < 10 ? 1 : 0,
    maximumFractionDigits: value < 10 ? 1 : 0
  })} km`;
}

export function formatCompactDate(value: string | null) {
  if (!value) return "Sem data";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sem data";
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date);
}

export function formatOpportunityDateLabel(item: RadarOpportunity) {
  if (item.closingAt) return `Prazo ${formatCompactDate(item.closingAt)}`;
  if (item.openingAt) return `Inicio ${formatCompactDate(item.openingAt)}`;
  if (item.publishedAt) return `Publicacao ${formatCompactDate(item.publishedAt)}`;
  return "Data nao informada";
}

export function formatOpportunityDeadlineLabel(item: RadarOpportunity) {
  if (item.closingAt) return `Até ${formatCompactDate(item.closingAt)}`;
  if (item.openingAt) return `Até ${formatCompactDate(item.openingAt)}`;
  if (item.publishedAt) return `Publicado em ${formatCompactDate(item.publishedAt)}`;
  return "Prazo não informado";
}

export function formatLocation(city: string | null, uf: string | null) {
  if (city && uf) return `${city}/${uf}`;
  if (city) return city;
  if (uf) return uf;
  return "Sem local";
}

export function formatCurrency(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "Valor não informado";
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function formatInteger(value: number | null) {
  if (value == null || !Number.isFinite(value)) return "—";
  return value.toLocaleString("pt-BR");
}

export function formatItemQuality(quality: OpportunityItemDataQuality | null | undefined) {
  if (quality === "HIGH") return "Alta qualidade";
  if (quality === "MEDIUM") return "Qualidade média";
  if (quality === "LOW") return "Qualidade baixa";
  return "Não avaliada";
}

export function formatRadarCardObject(item: { objectSummary: string; caseName: string }) {
  const source = (item.objectSummary || item.caseName || "Objeto nao informado no retorno publico.").trim();
  if (source.length <= 150) return source;
  return `${source.slice(0, 149).trimEnd()}...`;
}

export function formatRadarEditalReference(item: {
  procurementNumber: string | null;
  numeroControlePncp: string;
  publicBiddingLabel?: string | null;
}) {
  return item.publicBiddingLabel ?? "Número público não identificado";
}

export function resolveImportExperienceStepIndex(stage: ImportExperienceStage) {
  if (stage === "error") return importExperienceSteps.length - 1;
  if (stage === "success") return importExperienceSteps.length;
  const index = importExperienceSteps.findIndex((step) => step.stage === stage);
  return index < 0 ? 0 : index;
}

export function resolveImportExperienceProgress(stage: ImportExperienceStage) {
  if (stage === "error" || stage === "success") return 100;
  const index = resolveImportExperienceStepIndex(stage);
  const progressByIndex = [72];
  return progressByIndex[index] ?? 18;
}

export function formatStartAnalysisError(payload: { error?: string; details?: unknown } | null) {
  const message = payload?.error?.trim() || "Falha ao enviar edital para analise.";
  const detail = typeof payload?.details === "string" && payload.details.trim() ? payload.details.trim() : null;
  if (!detail || detail === message) return message;
  return `${message} ${detail}`;
}

export function pause(ms: number) {
  return new Promise<void>((resolve) => { window.setTimeout(resolve, ms); });
}
