// Funções puras do radar — sem JSX, sem hooks

import type {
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
import type {
  OpportunityQuickScore,
  OpportunityRecommendationLabel,
  OpportunityScoreUserProfile
} from "@/server/core/scoring";
import {
  buildOpportunityCardScorePresentation,
} from "@/server/core/scoring/scoring-presenter";
import {
  buildOpportunityQuickScore,
} from "@/server/core/scoring/scoring-engine";
import { normalizeOpportunityObject as normalizeOpportunityObjectData } from "@/lib/opportunity-object";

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
    version: "catalog-strict-v3",
    mode,
    page: selectedPage,
    pageSize: mode === "top50" ? 50 : RADAR_SEARCH_PAGE_SIZE,
    query: snapshot.query,
    uf: snapshot.uf,
    city: snapshot.city,
    modality: snapshot.modality,
    daysBack: snapshot.daysBack,
    ufs: snapshot.ufs,
    modalities: snapshot.modalities,
    selectedCatalog: snapshot.selectedCatalog
      ? {
          type: snapshot.selectedCatalog.type,
          code: snapshot.selectedCatalog.code,
          description: snapshot.selectedCatalog.description,
          equivalentTerms: snapshot.selectedCatalog.equivalentTerms,
        }
      : null,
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

export type RadarOpportunityCardPresentation = {
  opportunityTypeLabel: string;
  sourceLabel: string;
  metadataBadges: string[];
  agencyLabel: string;
  controlLabel: string;
  lastSyncLabel: string;
  shortObject: string;
  displayTitle: string;
  displaySubtitle?: string;
  normalizedObjectCategory: NormalizedOpportunityObjectCategory | null;
  isWeakObjectTitle: boolean;
  estimatedValue: number | null;
  locationLabel: string;
  deadlineLabel: string;
  deadlineExactLabel: string;
  deadlineTypeLabel: string;
  decisionLabel: OpportunityRecommendationLabel;
  decisionReason: string;
  adherenceScore: number;
  licitaScore: number;
  licitaScoreLabel: string;
  confidenceLabel: string;
  confidenceReason: string;
  scoreBreakdownTooltip: string;
  scoreBreakdownItems: Array<{ label: string; value: number; status: "confirmed" | "partial" | "pending" }>;
  totalScore: number;
  scoreConfidence: OpportunityQuickScore["confidence"];
  quickScore: OpportunityQuickScore;
  riskLevel: "baixo" | "medio" | "alto";
  riskFlags: OpportunityQuickScore["redFlags"];
  missingInfo: string[];
  editalStatusLabel: string;
  editalAnalysisNotice: string;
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

export type NormalizedOpportunityObjectCategory =
  | "material_consumo"
  | "material_higiene"
  | "material_expediente"
  | "material_escolar"
  | "pneus_automotivo"
  | "material_eletrico"
  | "software_licenciamento"
  | "infraestrutura_ti"
  | "materiais_diversos";

export type OpportunityObjectDisplayInput = {
  shortObjectEnriched?: string | null;
  rawObject?: string | null;
  fullObject?: string | null;
  itemDescription?: string | null;
  lotDescription?: string | null;
  portalSummary?: string | null;
  category?: string | null;
  itemName?: string | null;
};

export type OpportunityObjectDisplay = {
  displayTitle: string;
  displaySubtitle?: string;
  normalizedObjectCategory: NormalizedOpportunityObjectCategory | null;
  isWeakObjectTitle: boolean;
  originalObject: string | null;
};

type ObjectCandidateSource =
  | "shortObjectEnriched"
  | "itemDescription"
  | "lotDescription"
  | "portalSummary"
  | "fullObject"
  | "rawObject";

const weakObjectTerms = new Set([
  "a",
  "aa",
  "item",
  "itens",
  "diversos",
  "diversas",
  "outros",
  "geral",
  "material",
  "materiais",
  "objeto",
  "produto",
  "produtos",
  "servico",
  "servicos"
]);

const genericObjectTerms = new Set(["diversos", "diversas", "outros", "geral"]);

export function normalizeOpportunityObject(input: OpportunityObjectDisplayInput): OpportunityObjectDisplay {
  const rawOriginal = pickFirstObjectText([
    input.rawObject,
    input.itemDescription,
    input.itemName,
    input.lotDescription,
    input.portalSummary,
    input.fullObject,
    input.shortObjectEnriched
  ]);
  const rawWasWeak = rawOriginal ? isWeakPortalObjectTitle(rawOriginal) : false;
  const candidates: Array<{ source: ObjectCandidateSource; value?: string | null }> = [
    { source: "shortObjectEnriched", value: input.shortObjectEnriched },
    { source: "itemDescription", value: input.itemDescription },
    { source: "itemDescription", value: input.itemName },
    { source: "lotDescription", value: input.lotDescription },
    { source: "portalSummary", value: input.portalSummary },
    { source: "fullObject", value: input.fullObject },
    { source: "rawObject", value: input.rawObject }
  ];
  const seen = new Set<string>();

  for (const candidate of candidates) {
    const cleaned = normalizeObjectDisplayText(candidate.value);
    if (!cleaned) continue;

    const key = normalizeTextForMatch(cleaned);
    if (seen.has(key)) continue;
    seen.add(key);

    const resolved = buildCandidateObjectDisplay({
      value: cleaned,
      source: candidate.source,
      categoryHint: input.category
    });

    if (resolved) {
      return {
        ...resolved,
        isWeakObjectTitle: rawWasWeak || resolved.isWeakObjectTitle,
        originalObject: resolved.originalObject ?? rawOriginal
      };
    }
  }

  return {
    displayTitle: "Objeto não identificado",
    displaySubtitle: rawOriginal ? `Termo original: "${truncateAtWord(rawOriginal, 80)}"` : undefined,
    normalizedObjectCategory: null,
    isWeakObjectTitle: Boolean(rawOriginal),
    originalObject: rawOriginal
  };
}

function buildCandidateObjectDisplay(input: {
  value: string;
  source: ObjectCandidateSource;
  categoryHint?: string | null;
}): OpportunityObjectDisplay | null {
  const cleaned = normalizeObjectDisplayText(input.value);
  if (!cleaned) return null;

  const licenseTitle = buildLicenseObjectTitle(cleaned);
  if (licenseTitle) {
    return {
      displayTitle: licenseTitle,
      normalizedObjectCategory: "software_licenciamento",
      isWeakObjectTitle: isWeakPortalObjectTitle(cleaned),
      originalObject: cleaned
    };
  }

  const semantic = buildSemanticObjectDisplay(cleaned, input.categoryHint);
  if (semantic) {
    return {
      ...semantic,
      isWeakObjectTitle: isWeakPortalObjectTitle(cleaned),
      originalObject: cleaned
    };
  }

  if (isInvalidPrimaryObjectTitle(cleaned)) {
    return null;
  }

  const stripped = stripProcurementPreamble(cleaned);
  const title = normalizeReadableObjectTitle(stripped || cleaned);
  if (isInvalidPrimaryObjectTitle(title)) {
    return null;
  }

  return {
    displayTitle: title, // Exibe o título completo sem truncamento
    normalizedObjectCategory: classifyObjectCategory(title, input.categoryHint),
    isWeakObjectTitle: false,
    originalObject: cleaned
  };
}

function buildSemanticObjectDisplay(
  value: string,
  categoryHint?: string | null
): Omit<OpportunityObjectDisplay, "isWeakObjectTitle" | "originalObject"> | null {
  const normalized = normalizeObjectRuleText(value);
  if (!normalized) return null;

  if (genericObjectTerms.has(normalized)) {
    return {
      displayTitle: "Aquisição de materiais diversos",
      displaySubtitle: "Objeto genérico informado no portal",
      normalizedObjectCategory: "materiais_diversos"
    };
  }

  const category = classifyObjectCategory(value, categoryHint);
  if (!category) return null;

  const conciseSource = isConciseObjectCandidate(value);
  if (!conciseSource && category !== "software_licenciamento" && category !== "infraestrutura_ti") {
    return null;
  }

  const productName = formatCommercialItemName(value);
  const subtitle = "Item identificado no portal";

  if (category === "material_consumo") {
    return {
      displayTitle: `Material de consumo — ${productName || "item identificado"}`,
      displaySubtitle: subtitle,
      normalizedObjectCategory: category
    };
  }

  if (category === "material_higiene") {
    return {
      displayTitle: `Material de higiene — ${productName || "item identificado"}`,
      displaySubtitle: subtitle,
      normalizedObjectCategory: category
    };
  }

  if (category === "material_expediente") {
    return {
      displayTitle: `Material de expediente — ${productName || "item identificado"}`,
      displaySubtitle: subtitle,
      normalizedObjectCategory: category
    };
  }

  if (category === "material_escolar") {
    return {
      displayTitle: `Material escolar — ${productName || "item identificado"}`,
      displaySubtitle: subtitle,
      normalizedObjectCategory: category
    };
  }

  if (category === "pneus_automotivo") {
    const title = /caminhonete|suv/i.test(normalized)
      ? "Pneu para caminhonete/SUV"
      : "Pneus e itens automotivos";
    return {
      displayTitle: title,
      displaySubtitle: subtitle,
      normalizedObjectCategory: category
    };
  }

  if (category === "material_eletrico") {
    return {
      displayTitle: `Material elétrico — ${productName || "item identificado"}`,
      displaySubtitle: subtitle,
      normalizedObjectCategory: category
    };
  }

  if (category === "software_licenciamento") {
    return {
      displayTitle: productName ? `Software/licenciamento — ${productName}` : "Software e licenciamento",
      displaySubtitle: subtitle,
      normalizedObjectCategory: category
    };
  }

  if (category === "infraestrutura_ti") {
    return {
      displayTitle: productName ? `Infraestrutura de TI — ${productName}` : "Infraestrutura de TI",
      displaySubtitle: subtitle,
      normalizedObjectCategory: category
    };
  }

  return null;
}

function classifyObjectCategory(
  value: string,
  categoryHint?: string | null
): NormalizedOpportunityObjectCategory | null {
  const normalized = normalizeObjectRuleText(`${categoryHint ?? ""} ${value}`);

  const countHits = (regexes: RegExp[]) =>
    regexes.reduce((acc, r) => acc + (r.test(normalized) ? 1 : 0), 0);

  // Hygiene / consumo — high confidence, single regex group suffices.
  if (/\balcool\b/.test(normalized)) return "material_consumo";
  if (/\bpapel higienico\b|\bsabonete\b|\bhigiene\b|\blimpeza\b|\bdesinfetante\b|\bdetergente\b/.test(normalized)) {
    return "material_higiene";
  }

  // Material escolar — require canonical terms, not loose keyword matches.
  if (/\bgiz de cera\b|\bgiz\b|\bcaderno\b|\bborracha\b|\bmaterial escolar\b/.test(normalized)) {
    return "material_escolar";
  }

  // Material expediente — require 2+ signals (caneta/lapis/toner/etc.) to avoid
  // false positives like "pasta de documento" (pasta = generic).
  if (
    countHits([/\bcaneta\b/, /\blapis\b/, /\btoner\b/, /\benvelope\b/, /\bmaterial de expediente\b/]) >= 2
  ) {
    return "material_expediente";
  }

  if (/\bpneu\b|\bpneus\b|\bcaminhonete\b|\bsuv\b|\bautomotivo\b|\bveiculo\b/.test(normalized)) {
    return "pneus_automotivo";
  }

  if (
    /\bfita alta fusao\b|\bfita isolante\b|\bdisjuntor\b|\bcabo eletrico\b|\bmaterial eletrico\b|\blampada\b/.test(normalized)
  ) {
    return "material_eletrico";
  }

  // Software/licenciamento — co-occurrence rule to kill false positives.
  // "licenca medica", "sistema de ultrasonografia" no longer match.
  const softwareSignals = [
    /\bsoftware\b/,
    /\bsistema\b/,
    /\bplataforma\b/,
    /\bsaas\b/,
    /\bsig\b/,
    /\berp\b/,
    /\bcrm\b/,
    /\bcloud\b/,
    /\baplicativo\b/,
    /\bapp\b/
  ];
  const licenseSignals = [
    /\blicen[çc]a[s]?\b/,
    /\blicenciamento\b/,
    /\bassinat?ura\b/,
    /\bsuporte t[ée]cnico\b/
  ];
  const softwareHits = countHits(softwareSignals);
  const licenseHits = countHits(licenseSignals);
  const softwarePhrase = /\bsoftware\s+(?:de|para|em)\b|\bplataforma\s+(?:de|para|em)\b/.test(
    normalized
  );
  const licensePhrase = /\blicen[çc]a[s]?\s+de\s+(?:software|uso|sistema)/.test(normalized);

  if (
    softwarePhrase ||
    licensePhrase ||
    softwareHits >= 2 ||
    (licenseHits >= 1 && softwareHits >= 1)
  ) {
    return "software_licenciamento";
  }

  // Infraestrutura TI — require 2+ device signals (servidor/storage/switch/etc.)
  // Single word "backup" alone is too weak.
  if (
    countHits([
      /\bservidor\b/,
      /\bstorage\b/,
      /\bdatacenter\b/,
      /\bswitch\b/,
      /\broteador\b/,
      /\bfirewall\b/,
      /\bnobreak\b/,
      /\bups\b/
    ]) >= 2
  ) {
    return "infraestrutura_ti";
  }

  if (/\bdiversos\b|\bdiversas\b/.test(normalized)) {
    return "materiais_diversos";
  }

  return null;
}

function buildLicenseObjectTitle(value: string) {
  const cleaned = stripProcurementPreamble(value);
  const normalized = normalizeTextForMatch(cleaned);
  if (!/\blicen[cç]as?\b|\bsoftware\b|\bplataforma\b|\bsaas\b/.test(normalized)) {
    return null;
  }

  const period = cleaned.match(/(?:por|pelo per[ií]odo de)\s+(\d{1,2})\s+mes(?:es)?/i)?.[1];
  const licenseSubject = cleaned.match(
    /licen[cç]as?\s+(?:de\s+uso\s+)?(?:da\s+plataforma\s+|do\s+software\s+)?([A-Za-z0-9+_.-]{2,}(?:\s+[A-Za-z0-9+_.-]{2,}){0,2})/i
  );

  if (licenseSubject) {
    const subject = normalizeSoftwareSubject(licenseSubject[1]);
    const suffix = normalized.includes("saas") ? " — SaaS" : " — software";
    return period ? `Licenças ${subject}${suffix} por ${period} meses` : `Licenças ${subject}${suffix}`;
  }

  if (isConciseObjectCandidate(cleaned)) {
    const subject = formatCommercialItemName(cleaned);
    return subject ? `Software/licenciamento — ${subject}` : "Software e licenciamento";
  }

  return null;
}

function normalizeSoftwareSubject(value: string) {
  return value
    .replace(/[,.].*$/g, "")
    .replace(/\b(em|por|para|pelo|pela)$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .split(/\s+/)
    .map((part) => {
      if (/^(saas|ti|erp|crm)$/i.test(part)) return part.toUpperCase();
      if (part === part.toUpperCase() && part.length <= 5) return part;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(" ");
}

function isConciseObjectCandidate(value: string) {
  const stripped = stripProcurementPreamble(value);
  const normalized = normalizeObjectRuleText(stripped);
  if (!normalized) return false;
  if (stripped.length > 80) return false;
  return !/\b(contratacao|contratacoes|registro de preco|registro de precos|prestacao|fornecimento continuado)\b/.test(normalized);
}

function isInvalidPrimaryObjectTitle(value: string) {
  const normalized = normalizeObjectRuleText(value);
  if (!normalized) return true;
  if (weakObjectTerms.has(normalized)) return true;
  if (/^\d+$/.test(normalized)) return true;
  if (/^(?:[a-z]\s*){1,3}$/.test(normalized.replace(/\s+/g, ""))) return true;

  const words = normalized.split(/\s+/).filter(Boolean);
  if (value.trim().length < 12 && words.length <= 1) return true;
  if (words.length === 1 && genericObjectTerms.has(words[0] ?? "")) return true;
  if (isTruncatedObjectTitle(value) && words.length <= 2) return true;

  return false;
}

function isWeakPortalObjectTitle(value: string) {
  const normalized = normalizeObjectRuleText(value);
  if (!normalized) return true;
  if (weakObjectTerms.has(normalized)) return true;
  if (/^\d+$/.test(normalized)) return true;

  const words = normalized.split(/\s+/).filter(Boolean);
  if (value.trim().length < 12 && words.length <= 1) return true;
  if (/^(?:[a-z]\s*){1,3}$/.test(normalized.replace(/\s+/g, ""))) return true;
  if (isTruncatedObjectTitle(value) && words.length <= 2) return true;

  return false;
}

function isTruncatedObjectTitle(value: string) {
  return /(?:\.\.\.|…|[,;:/-])\s*$/.test(value.trim());
}

function normalizeObjectDisplayText(value: string | null | undefined) {
  if (!value) return "";
  const normalized = value
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .replace(/^[`"'“”‘’]+|[`"'“”‘’]+$/g, "")
    .replace(/^objeto\s*[:\-–—]\s*/i, "")
    .trim();

  return normalizeOpportunityObjectData(normalized).clean
    .replace(/^objeto\s*[:\-–—]\s*/i, "")
    .trim();
}

function normalizeObjectRuleText(value: string) {
  return normalizeTextForMatch(value)
    .replace(/[^a-z0-9/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeReadableObjectTitle(value: string) {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) return normalized;
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function pickFirstObjectText(values: Array<string | null | undefined>) {
  return values
    .map((value) => normalizeObjectDisplayText(value))
    .find((value) => value.length > 0) ?? null;
}

function formatCommercialItemName(value: string) {
  const normalized = stripProcurementPreamble(value)
    .toLowerCase()
    .replace(/\s*[-–—]\s*(smcc|srp|registro de pre[cç]os?|item\s*\d+)\s*$/i, "")
    .replace(/\bcor\s+(azul|preta|vermelha|verde|amarela)\b/gi, "$1")
    .replace(/\bcom\s+v[aá]rias\s+cores\b/gi, "")
    .replace(/\bradial\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  return restoreCommonPortugueseAccents(normalized)
    .replace(/\bsuv\b/gi, "SUV")
    .replace(/\bti\b/gi, "TI")
    .replace(/\bsaas\b/gi, "SaaS")
    .trim();
}

function restoreCommonPortugueseAccents(value: string) {
  return value
    .replace(/\balcool\b/g, "álcool")
    .replace(/\batoxico\b/g, "atóxico")
    .replace(/\bfusao\b/g, "fusão")
    .replace(/\beletrico\b/g, "elétrico")
    .replace(/\bhigienico\b/g, "higiênico")
    .replace(/\blapis\b/g, "lápis")
    .replace(/\blicencas\b/g, "licenças")
    .replace(/\blicenca\b/g, "licença")
    .replace(/\baquisicao\b/g, "aquisição")
    .replace(/\bservicos\b/g, "serviços")
    .replace(/\bservico\b/g, "serviço");
}

function extractPortalObjectDisplayInput(portalRawMetadata: unknown): Partial<OpportunityObjectDisplayInput> {
  const metadata = asObjectRecord(portalRawMetadata);
  if (!metadata) return {};

  const itemList = Array.isArray(metadata.itemList) ? metadata.itemList : [];
  const firstItem = itemList
    .map(asObjectRecord)
    .find((item): item is Record<string, unknown> => Boolean(item));
  const searchItem = asObjectRecord(metadata.searchItem);
  const detail = asObjectRecord(metadata.detail);

  return {
    itemDescription:
      readObjectString(firstItem, ["description", "originalDescription", "descricao", "itemDescription", "objeto", "resumo"]) ??
      readObjectString(metadata, ["itemDescription", "itemDescricao", "descricaoItem"]),
    itemName: readObjectString(firstItem, ["itemName", "nome", "name"]),
    lotDescription: readObjectString(firstItem, ["lotDescription", "loteDescription", "descricaoLote"]),
    portalSummary:
      readObjectString(metadata, ["objectSummary", "resumo", "portalSummary"]) ??
      readObjectString(detail, ["resumo", "objetoCompra"]) ??
      readObjectString(searchItem, ["resumo", "objetoCompra"]),
    category: readObjectString(metadata, ["category", "categoria"])
  };
}

function asObjectRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function readObjectString(record: Record<string, unknown> | null | undefined, keys: string[]) {
  if (!record) return null;

  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }

  return null;
}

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

export function resolveSourceLabel(item: RadarOpportunity) {
  const rawPortal = (item.portalSourceName ?? item.externalPortalName ?? "").trim();
  const normalizedPortal = normalizeTextForMatch(rawPortal);

  // Check sourceKind first to identify portal sources
  const sourceKind = (item as any).sourceKind ?? "";
  if (sourceKind.startsWith("portal:")) {
    const portalId = sourceKind.replace("portal:", "");
    const portalLabels: Record<string, string> = {
      licitardigital: "Licitar Digital",
      sc: "Portal SC",
      ba: "Portal BA",
      al: "Portal AL",
      mt: "Portal MT",
      ro: "Portal RO",
      mg: "Portal MG",
      pa: "Portal PA",
      pe: "Portal PE",
      pb: "Portal PB",
      am: "Portal AM",
      rs: "Portal RS"
    };
    return portalLabels[portalId] ?? `Portal ${portalId.toUpperCase()}`;
  }

  if (/comprasgov|comprasnet/.test(normalizedPortal)) return "ComprasGov";
  if (/\bbll\b|bolsa de licitacoes/.test(normalizedPortal)) return "BLL";
  if (/\bbnc\b|bolsa nacional/.test(normalizedPortal)) return "BNC";
  if (/compras ?mg|minas gerais/.test(normalizedPortal)) return "ComprasMG";
  if (/licitanet/.test(normalizedPortal)) return "Licitanet";
  if (rawPortal && rawPortal !== "PNCP") return truncateAtWord(rawPortal, 18);

  const sourceLabels: Record<OpportunitySource, string> = {
    PNCP: "PNCP",
    DOU: "DOU",
    DOE_SP: "DOE SP",
    DOE_MG: "ComprasMG",
    LICITANET: "Licitanet",
    PORTAL: "Outro portal",
    QUERIDO_DIARIO: "Querido Diário",
    SC: "Portal SC",
    AL: "Portal AL",
    DF: "Portal DF",
    MA: "Portal MA",
    PI: "Portal PI",
    SE: "Portal SE",
    TO: "Portal TO",
    MT: "Portal MT",
    RO: "Portal RO",
    MG: "Portal MG",
    BA: "Portal BA",
    PA: "Portal PA",
    PE: "Portal PE",
    PB: "Portal PB",
    AM: "Portal AM",
    RS: "Portal RS",
    AC: "Portal AC",
    AP: "Portal AP",
    CE: "Portal CE",
    ES: "Portal ES",
    GO: "Portal GO",
    MS: "Portal MS",
    PR: "Portal PR",
    RJ: "Portal RJ",
    RN: "Portal RN",
    RR: "Portal RR",
    SP: "Portal SP",
    LICITARDIGITAL: "Licita Digital"
  };

  return sourceLabels[item.source] ?? "Portal não identificado";
}

function buildOpportunityObjectDisplay(item: RadarOpportunity) {
  const portalFields = extractPortalObjectDisplayInput(item.portalRawMetadata);
  const objectRaw = item.objectRaw ?? item.sourceRawText ?? item.objectSummary;
  const objectClean = item.objectClean ?? normalizeOpportunityObjectData(objectRaw).clean;

  const result = normalizeOpportunityObject({
    shortObjectEnriched: item.objectSummary || buildLicenseObjectTitle(objectClean),
    rawObject: objectClean,
    fullObject: objectRaw,
    itemDescription: portalFields.itemDescription,
    lotDescription: portalFields.lotDescription,
    portalSummary: portalFields.portalSummary ?? item.pncpVisibleTitle ?? item.caseName,
    category: portalFields.category ?? item.objectCategory ?? item.modality,
    itemName: portalFields.itemName
  });

  // Fix: when normalizeOpportunityObject returns the placeholder but we have real text
  // available from the item, use that text directly as displayTitle so the card is never empty.
  if (result.displayTitle === "Objeto não identificado") {
    const fallbackText =
      item.objectSummary ||
      item.objectClean ||
      item.caseName ||
      item.objectRaw ||
      item.sourceRawText;
    if (fallbackText && fallbackText.trim().length > 0) {
      result.displayTitle = fallbackText.trim(); // Exibe o texto completo sem truncamento
      result.isWeakObjectTitle = true;
    }
  }

  return result;
}

function getAdherenceScore(item: RadarOpportunity) {
  // profileFitScore: 0-100, aiRelevanceScore: 0-10, decisionConfidence: 0-100
  const candidates = [
    item.profileFitScore,
    item.aiRelevanceScore != null ? item.aiRelevanceScore * 10 : null,
    item.decisionConfidence
  ];
  const score = candidates.find((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (score == null) return null;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function buildDeadlinePresentation(item: RadarOpportunity) {
  const dateValue = item.closingAt ?? item.openingAt ?? null;
  const deadlineType = item.closingAt ? "Prazo para proposta" : item.openingAt ? "Prazo de disputa" : "Prazo";
  if (!dateValue) {
    return {
      label: "Prazo não identificado",
      exactLabel: "Não informado",
      typeLabel: deadlineType,
      isClosed: false,
      isShort: false
    };
  }

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return {
      label: "Prazo não identificado",
      exactLabel: "Não informado",
      typeLabel: deadlineType,
      isClosed: false,
      isShort: false
    };
  }

  // Usar comparação por data calendário (ignorar horas)
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const deadlineStart = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffMs = deadlineStart.getTime() - todayStart.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const exactLabel = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);

  if (diffMs < 0) {
    return {
      label: "Prazo encerrado — validar reabertura",
      exactLabel,
      typeLabel: deadlineType,
      isClosed: true,
      isShort: false
    };
  }

  if (diffDays <= 0) return { label: "Hoje", exactLabel, typeLabel: deadlineType, isClosed: false, isShort: true };
  if (diffDays === 1) return { label: "Amanhã", exactLabel, typeLabel: deadlineType, isClosed: false, isShort: true };
  if (diffDays <= 7) return { label: `Em ${diffDays} dias`, exactLabel, typeLabel: deadlineType, isClosed: false, isShort: true };

  return { label: `Em ${diffDays} dias`, exactLabel, typeLabel: deadlineType, isClosed: false, isShort: false };
}

function resolveCommercialRisk(riskLevel: OpportunityRiskLevel) {
  if (riskLevel === "BAIXO") return "baixo";
  if (riskLevel === "MEDIO") return "medio";
  return "alto";
}

function buildRadarOpportunityQuickScore(
  item: RadarOpportunity,
  objectDisplay: OpportunityObjectDisplay,
  userProfile?: OpportunityScoreUserProfile | null
) {
  return buildOpportunityQuickScore(
    {
      id: item.numeroControlePncp,
      rawObject: item.objectClean ?? item.objectSummary,
      fullObject: item.objectRaw ?? item.sourceRawText ?? item.objectClean ?? item.objectSummary,
      displayTitle: objectDisplay.displayTitle,
      displaySubtitle: objectDisplay.displaySubtitle,
      objectText: [
        objectDisplay.displayTitle,
        objectDisplay.displaySubtitle,
        item.objectSummary,
        item.objectClean,
        item.objectRaw,
        item.caseName,
        item.sourceRawText,
        item.modality,
        item.publicBiddingLabel
      ].filter(Boolean).join(" "),
      category: item.modality,
      normalizedObjectCategory: objectDisplay.normalizedObjectCategory,
      isWeakObjectTitle: objectDisplay.isWeakObjectTitle,
      estimatedValue: item.estimatedValue,
      openingAt: item.openingAt,
      closingAt: item.closingAt,
      modality: item.modality,
      status: item.status,
      editalAvailable: item.editalAvailable,
      source: item.source,
      sourceConfidence: item.confidence,
      portalStatus: item.portalStatus,
      normalizedItemCount: item.normalizedItemCount,
      normalizedItemsQuality: item.normalizedItemsQuality,
      precomputedAdherenceScore: getAdherenceScore(item),
      precomputedAdherenceReasons: item.profileFitReasons ?? item.decisionReasons ?? [],
      aiRelevanceScore: item.aiRelevanceScore,
      aiRelevanceJustification: item.aiRelevanceJustification,
      analysisStatus: item.analysisStatus
    },
    userProfile
  );
}

function buildCardTagsForDisplay(primary: string[], deadline: { isClosed: boolean; isShort: boolean }) {
  const ordered = [
    ...primary,
    deadline.isClosed ? "Prazo encerrado" : null,
    !deadline.isClosed && deadline.isShort ? "Prazo crítico" : null
  ].filter((tag): tag is string => Boolean(tag));
  const unique: string[] = [];
  const seen = new Set<string>();

  for (const tag of ordered) {
    const key = normalizeTextForMatch(tag);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(tag);
  }

  return {
    visible: unique.slice(0, 4),
    hidden: unique.slice(4)
  };
}

function hasSrpSignal(item: RadarOpportunity) {
  return /\bsrp\b|ata de registro|sistema de registro de pre[cç]os|registro de pre[cç]os/i.test(
    `${item.objectSummary} ${item.caseName} ${item.modality ?? ""} ${item.publicBiddingLabel ?? ""}`
  );
}

function buildControlLabel(item: RadarOpportunity) {
  const value =
    item.publicBiddingLabel ??
    item.procurementNumber ??
    item.pncpControlNumber ??
    item.numeroControlePncp;

  return value ? truncateAtWord(value, 32) : "Controle não informado";
}

function buildLastSyncLabel(item: RadarOpportunity) {
  const value = item.lastProcessedAt ?? item.portalEnrichedAt ?? item.publishedAt;
  if (!value) return "Atualização não informada";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Atualização não informada";

  return `Atualizado em ${new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date)}`;
}

function buildEditalStatusLabel(item: RadarOpportunity) {
  if (item.analysisStatus === "ANALYZED") return "Edital analisado";
  if (item.analysisStatus === "PROCESSING") return "Edital em análise";
  if (item.editalAvailable === false) return "Edital não localizado";
  return "Edital ainda não analisado";
}

function buildEditalAnalysisNotice(item: RadarOpportunity) {
  if (item.analysisStatus === "ANALYZED") return "Riscos extraídos da análise completa.";
  if (item.analysisStatus === "PROCESSING") return "Leitura do edital em andamento.";
  if (item.editalAvailable === false) return "Riscos pendentes: edital não localizado.";
  return "Riscos pendentes de leitura. Clique para analisar o edital.";
}

function buildMetadataBadges(item: RadarOpportunity, sourceLabel: string, opportunityTypeLabel: string) {
  const badges = [sourceLabel, opportunityTypeLabel];
  if (hasSrpSignal(item)) badges.push("SRP / Ata");
  badges.push(buildControlLabel(item));
  return badges.filter(Boolean).slice(0, 4);
}

function buildScoreBreakdownItems(score: OpportunityQuickScore) {
  return [
    {
      label: "Aderência",
      value: score.scoreBreakdown.commercialFitScore,
      status: score.scoreBreakdownStatus.commercialFit
    },
    {
      label: "Habilitação",
      value: score.scoreBreakdown.qualificationRiskScore,
      status: score.scoreBreakdownStatus.qualificationRisk
    },
    {
      label: "Prazo",
      value: score.scoreBreakdown.deadlineFeasibilityScore,
      status: score.scoreBreakdownStatus.deadlineFeasibility
    },
    {
      label: "Órgão/Concorrência",
      value: score.scoreBreakdown.competitionAgencyScore,
      status: score.scoreBreakdownStatus.competitionAgency
    },
    {
      label: "Estratégia",
      value: score.scoreBreakdown.strategicRelevanceScore,
      status: score.scoreBreakdownStatus.strategicRelevance
    }
  ];
}

function buildScoreBreakdownTooltip(score: OpportunityQuickScore) {
  return buildScoreBreakdownItems(score)
    .map((item) => `${item.label}: ${item.status === "pending" ? "pendente" : item.value}`)
    .join(" • ");
}

export function buildRadarOpportunityCardPresentation(
  item: RadarOpportunity,
  userProfile?: OpportunityScoreUserProfile | null
): RadarOpportunityCardPresentation {
  const riskSignal = computeOpportunityRiskSignal(item);
  const deadline = buildDeadlinePresentation(item);
  const riskLevel = resolveCommercialRisk(riskSignal.level);
  const objectDisplay = buildOpportunityObjectDisplay(item);
  const quickScore = buildRadarOpportunityQuickScore(item, objectDisplay, userProfile);
  const scoreCard = buildOpportunityCardScorePresentation(quickScore);
  const tags = buildCardTagsForDisplay(quickScore.cardTags, deadline);
  const opportunityTypeLabel = resolveOpportunityTypeLabel(item);
  const sourceLabel = resolveSourceLabel(item);

  return {
    opportunityTypeLabel,
    sourceLabel,
    metadataBadges: buildMetadataBadges(item, sourceLabel, opportunityTypeLabel),
    agencyLabel: item.agency || "Órgão não informado",
    controlLabel: buildControlLabel(item),
    lastSyncLabel: buildLastSyncLabel(item),
    shortObject: objectDisplay.displayTitle,
    displayTitle: objectDisplay.displayTitle,
    displaySubtitle: objectDisplay.displaySubtitle,
    normalizedObjectCategory: objectDisplay.normalizedObjectCategory,
    isWeakObjectTitle: objectDisplay.isWeakObjectTitle,
    estimatedValue: item.estimatedValue,
    locationLabel: formatLocation(item.city, item.uf).replace("Sem local", "Local não informado"),
    deadlineLabel: deadline.label,
    deadlineExactLabel: deadline.exactLabel,
    deadlineTypeLabel: deadline.typeLabel,
    decisionLabel: quickScore.recommendationLabel,
    decisionReason: quickScore.recommendationReason,
    adherenceScore: quickScore.adherenceScore,
    licitaScore: quickScore.licitaScore,
    licitaScoreLabel: scoreCard.scoreLabel,
    confidenceLabel: scoreCard.confidenceLabel,
    confidenceReason: quickScore.confidenceReason,
    scoreBreakdownTooltip: buildScoreBreakdownTooltip(quickScore),
    scoreBreakdownItems: buildScoreBreakdownItems(quickScore),
    totalScore: quickScore.totalScore,
    scoreConfidence: quickScore.confidence,
    quickScore,
    riskLevel,
    riskFlags: quickScore.redFlags.slice(0, 3),
    missingInfo: quickScore.missingInfo,
    editalStatusLabel: buildEditalStatusLabel(item),
    editalAnalysisNotice: buildEditalAnalysisNotice(item),
    commercialTags: tags.visible,
    hiddenCommercialTags: tags.hidden,
    shortWarning: quickScore.shortWarning,
    primaryActionLabel: quickScore.nextBestAction,
    secondaryActionLabel: "Ver detalhes",
    decisionTooltip: scoreCard.recommendationTooltip,
    riskTooltip: riskSignal.reason,
    sourceTooltip: item.portalSourceName ?? item.externalPortalName ?? formatOpportunitySource(item.source),
    missingValidationTooltip: "Validar requisitos técnicos, habilitação, marca aceita, anexos e prazo diretamente no edital."
  };
}

export function resolveOpportunityCardStatus(
  item: RadarOpportunity,
  userProfile?: OpportunityScoreUserProfile | null
): {
  label: OpportunityRecommendationLabel;
  tone: "success" | "warning" | "neutral" | "monitor";
  totalScore: number;
  confidence: OpportunityQuickScore["confidence"];
} {
  const card = buildRadarOpportunityCardPresentation(item, userProfile);
  const tone =
    card.quickScore.recommendationLevel === "high_priority"
      ? "success"
      : card.quickScore.recommendationLevel === "out_of_profile"
        ? "neutral"
        : card.quickScore.recommendationLevel === "monitor"
          ? "monitor"
          : "warning";

  return {
    label: card.decisionLabel,
    tone,
    totalScore: card.totalScore,
    confidence: card.scoreConfidence
  };
}

export function matchQuickPreset(
  item: RadarOpportunity,
  preset: RadarQuickPreset,
  userProfile?: OpportunityScoreUserProfile | null
) {
  if (preset === "all") return true;
  if (preset === "prioritize_ai") return resolveOpportunityCardStatus(item, userProfile).label === "Alta prioridade";
  if (preset === "analyze_ai") return resolveOpportunityCardStatus(item, userProfile).label === "Avaliar restrições";
  if (preset === "risk_ai") return resolveOpportunityCardStatus(item, userProfile).label === "Fora do perfil";
  if (preset === "monitor_ai") return resolveOpportunityCardStatus(item, userProfile).label === "Monitorar";
  if (preset === "high_confidence_ai") {
    const status = resolveOpportunityCardStatus(item, userProfile);
    return (
      status.confidence === "high" ||
      (typeof item.decisionConfidence === "number" &&
        Number.isFinite(item.decisionConfidence) &&
        item.decisionConfidence >= 75)
    );
  }
  if (preset === "high_value") return typeof item.estimatedValue === "number" && item.estimatedValue >= 500_000;
  if (preset === "without_value") return item.estimatedValue == null || item.estimatedValue <= 0;

  const now = Date.now();
  const closingTimestamp = getOptionalTimestamp(item.closingAt);
  if (preset === "open") {
    if (closingTimestamp == null) return true;
    return closingTimestamp >= now;
  }
  if (preset === "critical") {
    if (closingTimestamp == null) return false;
    return closingTimestamp >= now && closingTimestamp - now <= 1000 * 60 * 60 * 48;
  }
  return true;
}

export function defaultOpportunityInsight(
  item: RadarOpportunity,
  status: OpportunityRecommendationLabel
) {
  if (status === "Fora do perfil") return "Baixa aderência ao perfil configurado; decisão final continua com você";
  if (status === "Monitorar") return "Acompanhar atualização dos dados antes de decidir";
  if (status === "Alta prioridade") return "Boa candidata para revisão rápida";
  if (/registro de pre[cç]o/i.test(`${item.objectSummary} ${item.caseName}`)) return "Registro de preço pode aumentar concorrência";
  if (/crea|respons[aá]vel t[eé]cnico|qualifica[cç][aã]o t[eé]cnica/i.test(`${item.objectSummary} ${item.caseName}`)) return "Exigência técnica merece revisão";
  return "Avaliar restrições antes de decidir";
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
    signals.push(`Distribuicao inicial: alta prioridade ${ai.orchestration.actionDistribution.PRIORIZAR}, avaliar restricoes ${ai.orchestration.actionDistribution.ANALISAR}, monitorar ${ai.orchestration.actionDistribution.MONITORAR}.`);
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
    PNCP: "PNCP", DOU: "DOU", DOE_SP: "DOE SP", DOE_MG: "DOE MG", LICITANET: "Licitanet", PORTAL: "Portal",
    QUERIDO_DIARIO: "Querido Diário",
    SC: "SC", AL: "AL", DF: "DF", MA: "MA", PI: "PI", SE: "SE", TO: "TO",
    MT: "MT", RO: "RO", MG: "MG", BA: "BA", PA: "PA", PE: "PE", PB: "PB",
    AM: "AM", RS: "RS", AC: "AC", AP: "AP", CE: "CE", ES: "ES", GO: "GO",
    MS: "MS", PR: "PR", RJ: "RJ", RN: "RN", RR: "RR", SP: "SP",
    LICITARDIGITAL: "Licita Digital"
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

export function formatCompactDateTime(value: string | null) {
  if (!value) return "Sem data";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Sem data";
  const parts = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  const readPart = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${readPart("day")}/${readPart("month")}/${readPart("year")} às ${readPart("hour")}:${readPart("minute")}`;
}

export function formatOpportunityDateLabel(item: RadarOpportunity) {
  if (item.closingAt) return `Prazo ${formatCompactDate(item.closingAt)}`;
  if (item.openingAt) return `Inicio ${formatCompactDate(item.openingAt)}`;
  if (item.publishedAt) return `Publicacao ${formatCompactDate(item.publishedAt)}`;
  return "Data não informada";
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
  if (value == null || !Number.isFinite(value)) return "Sigiloso";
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
  const normalized = normalizeOpportunityObjectData(item.objectSummary || item.caseName);
  const source = (normalized.summary || normalized.clean || "Objeto não informado no retorno público.").trim();
  return truncateAtWord(source, 150);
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
  const message = payload?.error?.trim() || "Falha ao enviar edital para análise.";
  const detail = typeof payload?.details === "string" && payload.details.trim() ? payload.details.trim() : null;
  if (!detail || detail === message) return message;
  return `${message} ${detail}`;
}

export function pause(ms: number) {
  return new Promise<void>((resolve) => { window.setTimeout(resolve, ms); });
}
