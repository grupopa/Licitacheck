"use client";

import type { Route } from "next";
import type { CSSProperties } from "react";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Bell,
  CalendarPlus,
  type LucideIcon,
  ExternalLink,
  Filter,
  LayoutGrid,
  ListOrdered,
  Loader2,
  MapPin,
  Clock3,
  MoreHorizontal,
  Rows3,
  Search,
  SlidersHorizontal,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Star,
  UserCircle,
  X,
} from "lucide-react";

import { AnalysisProgressModal } from "@/components/shared/analysis-progress-modal";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BrazilState } from "@/lib/brazil-geo";
import { formatCnpj, isValidCnpj, normalizeCnpj } from "@/lib/cnpj";
import { writeRadarDetailSnapshot } from "@/lib/radar-detail-cache";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { cn } from "@/lib/utils";

type RadarOpportunity = {
  numeroControlePncp: string;
  source: OpportunitySource;
  confidence: OpportunityConfidence;
  procurementNumber: string | null;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  distanceFromReferenceKm?: number | null;
  profileFitScore?: number | null;
  profileFitTier?: "HIGH" | "MEDIUM" | "LOW" | null;
  profileFitReasons?: string[] | null;
  aiRelevanceScore?: number | null;
  aiRelevanceJustification?: string | null;
  historySignalScore?: number | null;
  historySignalReasons?: string[] | null;
  decisionConfidence?: number | null;
  decisionAction?: "PRIORIZAR" | "ANALISAR" | "MONITORAR" | null;
  decisionReasons?: string[] | null;
  decisionAudit?: {
    model: "decision-layer-v3";
    layers: {
      baseline: number;
      fit: number;
      ai: number;
      history: number;
      distance: number;
      timing: number;
    };
  } | null;
  modality: string | null;
  objectSummary: string;
  estimatedValue: number | null;
  publishedAt: string | null;
  openingAt: string | null;
  closingAt: string | null;
  status: string | null;
  pncpUrl: string;
  sourceUrl: string | null;
  sourceRawText: string | null;
  externalProcessNumber: string | null;
  externalPortalName: string | null;
  editalAvailable: boolean;
  possibleDuplicateOf: string | null;
  duplicateCandidate: boolean;
  duplicateReason: string | null;
  duplicateScore: number | null;
  portalStatus: PortalEnrichmentStatus;
  portalSourceName: string | null;
  portalSourceUrl: string | null;
  portalRawMetadata: unknown;
  portalEnrichedAt: string | null;
  enrichmentCandidate: unknown;
  enrichmentError: string | null;
  normalizedItemCount: number;
  normalizedItemsEstimatedTotalValue: number | null;
  normalizedItemsQuality: OpportunityItemDataQuality | null;
  processingStage: OpportunityProcessingStage;
  lastProcessedAt: string | null;
  processUrl: string | null;
  analysisStatus?: AnalysisPipelineStatus;
  analysisId?: string | null;
};

type OpportunitySource = "PNCP" | "DOU" | "DOE_SP" | "DOE_MG" | "LICITANET" | "PORTAL";
type OpportunityConfidence = "HIGH" | "MEDIUM" | "LOW";
type PortalEnrichmentStatus = "NONE" | "PENDING" | "ENRICHED" | "CANDIDATE" | "FAILED" | "DISABLED";
type OpportunityItemDataQuality = "HIGH" | "MEDIUM" | "LOW";
type OpportunityProcessingStage = "BASIC" | "ENRICHING" | "ENRICHED" | "ANALYZED";

function cacheRadarDetailSnapshot(item: RadarOpportunity) {
  writeRadarDetailSnapshot({
    numeroControlePncp: item.numeroControlePncp,
    source: item.source,
    confidence: item.confidence,
    procurementNumber: item.procurementNumber,
    caseName: item.caseName,
    agency: item.agency,
    uf: item.uf,
    city: item.city,
    modality: item.modality,
    objectSummary: item.objectSummary,
    estimatedValue: item.estimatedValue,
    publishedAt: item.publishedAt,
    openingAt: item.openingAt,
    closingAt: item.closingAt,
    status: item.status,
    pncpUrl: item.pncpUrl,
    sourceUrl: item.sourceUrl,
    sourceRawText: item.sourceRawText,
    externalProcessNumber: item.externalProcessNumber,
    externalPortalName: item.externalPortalName,
    editalAvailable: item.editalAvailable,
    possibleDuplicateOf: item.possibleDuplicateOf,
    duplicateCandidate: item.duplicateCandidate,
    duplicateReason: item.duplicateReason,
    duplicateScore: item.duplicateScore,
    portalStatus: item.portalStatus,
    portalSourceName: item.portalSourceName,
    portalSourceUrl: item.portalSourceUrl,
    portalRawMetadata: item.portalRawMetadata,
    portalEnrichedAt: item.portalEnrichedAt,
    enrichmentCandidate: item.enrichmentCandidate,
    enrichmentError: item.enrichmentError,
    normalizedItemCount: item.normalizedItemCount,
    normalizedItemsEstimatedTotalValue: item.normalizedItemsEstimatedTotalValue,
    normalizedItemsQuality: item.normalizedItemsQuality,
    processingStage: item.processingStage,
    lastProcessedAt: item.lastProcessedAt,
    processUrl: item.processUrl,
    analysisStatus: item.analysisStatus ?? "NOT_ANALYZED",
    analysisId: item.analysisId ?? null
  });
}

type RadarSearchResponse = {
  items: RadarOpportunity[];
  total: number;
  page: number;
  pageSize: number;
  personalization?: {
    referenceUf: string | null;
    referenceCity: string | null;
    distanceEnabled: boolean;
    fitEnabled?: boolean;
  } | null;
  ai?: {
    interpretation?: {
      source: "deterministic" | "ai";
      queryTerms: string | null;
      uf: string | null;
      city: string | null;
      modality: string | null;
      somenteAbertas: boolean;
      confidence: number | null;
      rationale: string | null;
    } | null;
    rerank?: {
      source: "deterministic" | "ai";
      topSignals: string[];
      coverage?: number | null;
    } | null;
    orchestration?: {
      strategy: "hybrid-ai-fit" | "rerank-focused" | "fit-personalized" | "baseline";
      averageConfidence: number | null;
      highConfidenceCount: number;
      actionDistribution: {
        PRIORIZAR: number;
        ANALISAR: number;
        MONITORAR: number;
      };
      decisionModel?: string;
      historyEnabled?: boolean;
      historySampleSize?: number;
      layerAverages?: {
        fit: number;
        ai: number;
        history: number;
        distance: number;
        timing: number;
      } | null;
    } | null;
  } | null;
};

type RadarPreferences = {
  keywords: string;
  ufs: string[];
  modalities: string[];
  city: string;
  daysBack: number;
};

type RadarBusinessProfile = {
  cnpj: string;
  companyName: string | null;
  tradeName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
  locationCity?: string | null;
  locationUf?: string | null;
  warning?: string | null;
  lastCnpjSyncAt?: string | null;
};

type RadarPreferencesPayload = {
  preferences?: Partial<RadarPreferences>;
  businessProfile?: RadarBusinessProfile | null;
};

type RadarMagicResponse = {
  ok?: boolean;
  error?: string;
  preferences?: Partial<RadarPreferences>;
  businessProfile?: RadarBusinessProfile | null;
  preview?: {
    total: number;
    count: number;
  };
};

type FilterMode =
  | "estado"
  | "cidade"
  | "modalidade"
  | "top50"
  | "favoritos"
  | "preferencias";

type RadarSortOption =
  | "relevance"
  | "decision_confidence"
  | "profile_fit"
  | "recent"
  | "oldest"
  | "nearest"
  | "opening_soon"
  | "opening_late"
  | "highest_value"
  | "lowest_value"
  | "agency_az";

type RadarViewMode = "grid" | "list";
type RadarResultScope = "all" | "saved" | "rejected";
type RadarQuickPreset =
  | "all"
  | "open"
  | "critical"
  | "high_value"
  | "without_value"
  | "prioritize_ai"
  | "analyze_ai"
  | "risk_ai"
  | "high_confidence_ai";

type RadarSearchSnapshot = {
  query: string;
  uf: string;
  city: string;
  modality: string;
  daysBack: string;
  codigoModoDisputa: string;
  cnpj: string;
  codigoUnidadeAdministrativa: string;
  idUsuario: string;
  somenteAbertas: boolean;
  ufs: string[];
  modalities: string[];
};

type PersistedRadarSearchState = RadarSearchSnapshot & {
  filterMode: FilterMode;
  page: number;
};

type PersistedRadarResponseCache = {
  searchKey: string;
  savedAt: string;
  response: RadarSearchResponse;
};

const RADAR_DEFAULT_DAYS_BACK = 7;
const RADAR_SEARCH_CACHE_TTL_MS = 1000 * 60 * 5;
const RADAR_SEARCH_PAGE_SIZE = 48;

type ImportExperienceStage =
  | "importing"
  | "success"
  | "error";

type AnalysisPipelineStatus = "NOT_ANALYZED" | "PROCESSING" | "ANALYZED";

type AnalysisPipelineState = {
  status: AnalysisPipelineStatus;
  analysisId: string | null;
};

const defaultState: RadarSearchResponse = {
  items: [],
  total: 0,
  page: 1,
  pageSize: RADAR_SEARCH_PAGE_SIZE
};

const defaultPreferences: RadarPreferences = {
  keywords: "",
  ufs: [],
  modalities: [],
  city: "",
  daysBack: RADAR_DEFAULT_DAYS_BACK
};

const FAVORITES_STORAGE_KEY = "licitacheck-radar-favorites";
const REJECTED_STORAGE_KEY = "licitacheck-radar-rejected";
const PREFERENCES_STORAGE_KEY = "licitacheck-radar-preferences";
const VIEW_MODE_STORAGE_KEY = "licitacheck-radar-view-mode";
const SEARCH_STATE_STORAGE_KEY = "licitacheck-radar-search-state";
const SEARCH_RESPONSE_STORAGE_KEY = "licitacheck-radar-search-response";
const opportunityCardRenderStyle = {
  contentVisibility: "auto",
  containIntrinsicSize: "280px"
} as CSSProperties;
const radarModalityOptions = [
  "Pregao Eletronico",
  "Pregao Presencial",
  "Concorrencia",
  "Dispensa",
  "Inexigibilidade",
  "Credenciamento",
  "Manifestacao de Interesse",
  "Pre-qualificacao",
  "Leilao Eletronico",
  "Leilao Presencial",
  "Leilao",
  "Concurso",
  "Dialogo Competitivo"
];

const filterMenu: Array<{
  key: FilterMode;
  label: string;
  icon: typeof Filter;
}> = [
  { key: "estado", label: "Por Estado", icon: Search },
  { key: "cidade", label: "Por Cidade", icon: MapPin },
  { key: "modalidade", label: "Por Modalidade", icon: Building2 },
  { key: "top50", label: "Top 50", icon: ListOrdered },
  { key: "favoritos", label: "Favoritos", icon: Star },
  { key: "preferencias", label: "Minhas preferencias", icon: SlidersHorizontal }
];

const radarSortOptions: Array<{ value: RadarSortOption; label: string }> = [
  { value: "relevance", label: "Relevancia da busca" },
  { value: "decision_confidence", label: "Maior confianca de decisao (IA)" },
  { value: "profile_fit", label: "Maior compatibilidade com meu perfil" },
  { value: "recent", label: "Mais recente primeiro" },
  { value: "oldest", label: "Mais antiga primeiro" },
  { value: "nearest", label: "Mais proximas da minha base" },
  { value: "opening_soon", label: "Abertura mais proxima" },
  { value: "opening_late", label: "Abertura mais distante" },
  { value: "highest_value", label: "Maior valor" },
  { value: "lowest_value", label: "Menor valor" },
  { value: "agency_az", label: "Orgao (A-Z)" }
];

const importExperienceSteps: Array<{
  stage: Exclude<ImportExperienceStage, "error" | "success">;
  label: string;
}> = [
  { stage: "importing", label: "Enviando edital para a fila de analise" }
];

function isFilterMode(value: unknown): value is FilterMode {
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
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter((item): item is string => typeof item === "string");
}

function normalizeStoredRadarSearchState(value: unknown): PersistedRadarSearchState | null {
  if (!value || typeof value !== "object") {
    return null;
  }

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
    ufs: readStoredStringArray(data.ufs)
      .map((item) => item.trim().toUpperCase())
      .filter(Boolean),
    modalities: readStoredStringArray(data.modalities)
      .map((item) => item.trim())
      .filter(Boolean)
  };
}

function createRadarSearchCacheKey(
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
    modalities: snapshot.modalities
  });
}

function normalizeStoredRadarResponseCache(value: unknown): PersistedRadarResponseCache | null {
  if (!value || typeof value !== "object") {
    return null;
  }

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

  return {
    searchKey: data.searchKey,
    savedAt: data.savedAt,
    response
  };
}

function isFreshRadarResponseCache(cache: PersistedRadarResponseCache, now = Date.now()) {
  const savedAt = new Date(cache.savedAt).getTime();
  return Number.isFinite(savedAt) && now - savedAt <= RADAR_SEARCH_CACHE_TTL_MS;
}

export function RadarOpportunitiesPanel() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSavingPreferences, startSavingPreferences] = useTransition();
  const [isApplyingMagicPreferences, startApplyingMagicPreferences] = useTransition();
  const [states, setStates] = useState<BrazilState[]>([]);
  const [citySuggestions, setCitySuggestions] = useState<string[]>([]);
  const [isLoadingCities, setIsLoadingCities] = useState(false);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [modality, setModality] = useState("");
  const codigoModoDisputa = "";
  const cnpj = "";
  const codigoUnidadeAdministrativa = "";
  const idUsuario = "";
  const somenteAbertas = true;
  const daysBack = String(RADAR_DEFAULT_DAYS_BACK);
  const [page, setPage] = useState(1);
  const [filterMode, setFilterMode] = useState<FilterMode>("estado");
  const [sortBy, setSortBy] = useState<RadarSortOption>("relevance");
  const [viewMode, setViewMode] = useState<RadarViewMode>("grid");
  const [resultScope, setResultScope] = useState<RadarResultScope>("all");
  const [quickPreset, setQuickPreset] = useState<RadarQuickPreset>("all");
  const [response, setResponse] = useState<RadarSearchResponse>(defaultState);
  const [favorites, setFavorites] = useState<Record<string, RadarOpportunity>>({});
  const [rejected, setRejected] = useState<Record<string, RadarOpportunity>>({});
  const [preferences, setPreferences] = useState<RadarPreferences>(defaultPreferences);
  const [businessProfile, setBusinessProfile] = useState<RadarBusinessProfile | null>(null);
  const [magicCnpj, setMagicCnpj] = useState("");
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiSearchSummary, setAiSearchSummary] = useState<string | null>(null);
  const [aiSearchSignals, setAiSearchSignals] = useState<string[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importingControls, setImportingControls] = useState<Record<string, true>>({});
  const [addingAgendaControls, setAddingAgendaControls] = useState<Record<string, true>>({});
  const [analysisPipelineState, setAnalysisPipelineState] = useState<
    Record<string, AnalysisPipelineState>
  >({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [importExperience, setImportExperience] = useState<{
    control: string;
    title: string;
    stage: ImportExperienceStage;
  } | null>(null);
  const [rotationOffset, setRotationOffset] = useState(() => Math.floor(Math.random() * 10_000));
  const [bootstrapSearchCompleted, setBootstrapSearchCompleted] = useState(false);
  const [restoredSearchState, setRestoredSearchState] = useState<PersistedRadarSearchState | null>(
    null
  );
  const [showCnpjOnboarding, setShowCnpjOnboarding] = useState(false);
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [cnpjProgressStep, setCnpjProgressStep] = useState(0);

  const favoriteItems = useMemo(
    () =>
      Object.values(favorites).sort((left, right) =>
        left.caseName.localeCompare(right.caseName, "pt-BR")
      ),
    [favorites]
  );
  const rejectedItems = useMemo(
    () =>
      Object.values(rejected).sort(
        (left, right) => getReferenceTimestamp(right) - getReferenceTimestamp(left)
      ),
    [rejected]
  );

  const isTop50Mode = filterMode === "top50";
  const responseItems = useMemo(() => dedupeRadarOpportunities(response.items), [response.items]);
  const searchItems = isTop50Mode ? responseItems.slice(0, 50) : responseItems;
  const savedItems = useMemo(
    () => favoriteItems.filter((item) => !rejected[item.numeroControlePncp]),
    [favoriteItems, rejected]
  );
  const allItems = useMemo(
    () =>
      (filterMode === "favoritos" ? favoriteItems : searchItems).filter(
        (item) => !rejected[item.numeroControlePncp]
      ),
    [favoriteItems, filterMode, rejected, searchItems]
  );
  const visibleItems =
    resultScope === "saved" ? savedItems : resultScope === "rejected" ? rejectedItems : allItems;
  const quickFilteredItems = useMemo(
    () => visibleItems.filter((item) => matchQuickPreset(item, quickPreset)),
    [quickPreset, visibleItems]
  );
  const allItemsTotal =
    filterMode === "favoritos" ? savedItems.length : isTop50Mode ? allItems.length : response.total;
  const visibleTotal =
    resultScope === "all"
      ? allItemsTotal
      : resultScope === "saved"
        ? savedItems.length
        : rejectedItems.length;
  const pageSize = isTop50Mode ? 50 : response.pageSize;
  const keepApiOrderForRelevance =
    resultScope === "all" &&
    filterMode !== "favoritos" &&
    shouldPreserveApiRelevanceOrder(response.ai);
  const sortedVisibleItems = useMemo(
    () => sortRadarItems(quickFilteredItems, sortBy, keepApiOrderForRelevance),
    [keepApiOrderForRelevance, quickFilteredItems, sortBy]
  );
  const renderItems = useMemo(() => {
    const shouldRotate =
      resultScope === "all" &&
      filterMode !== "favoritos" &&
      quickPreset === "all" &&
      sortBy === "relevance";

    if (!shouldRotate) {
      return sortedVisibleItems;
    }

    return rotateRadarItems(sortedVisibleItems, rotationOffset);
  }, [
    filterMode,
    quickPreset,
    resultScope,
    rotationOffset,
    sortBy,
    sortedVisibleItems
  ]);
  const renderedCount = renderItems.length;
  const hasImportInFlight = Object.keys(importingControls).length > 0;
  const quickPresetCounts = useMemo(
    () => ({
      all: visibleItems.length,
      open: visibleItems.filter((item) => matchQuickPreset(item, "open")).length,
      critical: visibleItems.filter((item) => matchQuickPreset(item, "critical")).length,
      high_value: visibleItems.filter((item) => matchQuickPreset(item, "high_value")).length,
      without_value: visibleItems.filter((item) => matchQuickPreset(item, "without_value")).length,
      prioritize_ai: visibleItems.filter((item) => matchQuickPreset(item, "prioritize_ai")).length,
      analyze_ai: visibleItems.filter((item) => matchQuickPreset(item, "analyze_ai")).length,
      risk_ai: visibleItems.filter((item) => matchQuickPreset(item, "risk_ai")).length,
      high_confidence_ai: visibleItems.filter((item) => matchQuickPreset(item, "high_confidence_ai"))
        .length
    }),
    [visibleItems]
  );
  const canPaginateResults =
    resultScope === "all" &&
    filterMode !== "favoritos" &&
    !isTop50Mode &&
    quickPreset === "all" &&
    allItemsTotal > pageSize;

  const totalPages = useMemo(() => {
    if (pageSize <= 0) {
      return 1;
    }

    return Math.max(1, Math.ceil(allItemsTotal / pageSize));
  }, [allItemsTotal, pageSize]);
  const availablePages = useMemo(
    () => Array.from({ length: totalPages }, (_, index) => index + 1),
    [totalPages]
  );

  const filteredCitySuggestions = useMemo(() => {
    const normalizedCity = normalizeCityText(city);
    const source = citySuggestions;

    if (!normalizedCity) {
      return source.slice(0, 40);
    }

    return source
      .filter((cityName) => normalizeCityText(cityName).includes(normalizedCity))
      .slice(0, 80);
  }, [city, citySuggestions]);

  const hasSavedPreferenceSignal = useMemo(() => {
    return Boolean(
      preferences.keywords.trim() ||
        preferences.city.trim() ||
        preferences.ufs.length > 0 ||
        preferences.modalities.length > 0
    );
  }, [preferences]);

  const hasRegisteredBusinessCnpj = useMemo(() => {
    const digits = String(businessProfile?.cnpj ?? "").replace(/\D/g, "");
    return digits.length === 14;
  }, [businessProfile?.cnpj]);

  useEffect(() => {
    if (!showCnpjOnboarding) {
      setCnpjProgressStep(0);
      return;
    }

    if (!isApplyingMagicPreferences) {
      return;
    }

    setCnpjProgressStep(1);
    const timer1 = window.setTimeout(() => setCnpjProgressStep(2), 550);
    const timer2 = window.setTimeout(() => setCnpjProgressStep(3), 1250);
    const timer3 = window.setTimeout(() => setCnpjProgressStep(4), 2150);

    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      window.clearTimeout(timer3);
    };
  }, [showCnpjOnboarding, isApplyingMagicPreferences]);

  useEffect(() => {
    void loadStates();

    try {
      const rawPreferences = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (rawPreferences) {
        const parsed = JSON.parse(rawPreferences) as Partial<RadarPreferences>;
        setPreferences(normalizeRadarPreferences(parsed));
      }

      const rawFavorites = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (rawFavorites) {
        setFavorites(JSON.parse(rawFavorites) as Record<string, RadarOpportunity>);
      }

      const rawRejected = window.localStorage.getItem(REJECTED_STORAGE_KEY);
      if (rawRejected) {
        setRejected(JSON.parse(rawRejected) as Record<string, RadarOpportunity>);
      }

      const rawViewMode = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (rawViewMode === "grid" || rawViewMode === "list") {
        setViewMode(rawViewMode);
      }

      const rawSearchState = window.localStorage.getItem(SEARCH_STATE_STORAGE_KEY);
      const storedSearchState = rawSearchState
        ? normalizeStoredRadarSearchState(JSON.parse(rawSearchState))
        : null;

      if (storedSearchState) {
        setRestoredSearchState(storedSearchState);
        setFilterMode(storedSearchState.filterMode);
        setQuery(storedSearchState.query);
        setUf(storedSearchState.uf);
        setCity(storedSearchState.city);
        setModality(storedSearchState.modality);
        setPage(storedSearchState.page);

        const rawCachedResponse = window.localStorage.getItem(SEARCH_RESPONSE_STORAGE_KEY);
        const cachedResponse = rawCachedResponse
          ? normalizeStoredRadarResponseCache(JSON.parse(rawCachedResponse))
          : null;
        const cacheKey = createRadarSearchCacheKey(
          storedSearchState.filterMode,
          storedSearchState,
          storedSearchState.page
        );

        if (cachedResponse?.searchKey === cacheKey) {
          setResponse(cachedResponse.response);
          const aiFeedback = summarizeRadarAiFeedback(cachedResponse.response.ai);
          setAiSearchSummary(aiFeedback.summary);
          setAiSearchSignals(aiFeedback.signals);
        }
      }
    } catch {
      // ignore local storage errors
    }

    void loadUserPreferences();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!bootstrapSearchCompleted) {
      return;
    }

    if (filterMode === "favoritos") {
      return;
    }

    if (filterMode === "preferencias" && !preferencesLoaded) {
      return;
    }

    fetchRadarData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, filterMode, preferencesLoaded]);

  useEffect(() => {
    if (!preferencesLoaded || bootstrapSearchCompleted) {
      return;
    }

    if (!hasRegisteredBusinessCnpj) {
      setShowCnpjOnboarding(true);
    }

    if (restoredSearchState) {
      setFilterMode(restoredSearchState.filterMode);
      fetchRadarData(restoredSearchState.page, {
        ...restoredSearchState,
        filterMode: restoredSearchState.filterMode
      });
    } else if (hasSavedPreferenceSignal) {
      setFilterMode("preferencias");
      fetchRadarData(1, {
        filterMode: "preferencias",
        query: preferences.keywords.trim(),
        city: preferences.city.trim(),
        daysBack: String(preferences.daysBack || RADAR_DEFAULT_DAYS_BACK),
        ufs: preferences.ufs.map((value) => value.trim().toUpperCase()).filter(Boolean),
        modalities: preferences.modalities.map((value) => value.trim()).filter(Boolean)
      });
    } else {
      fetchRadarData(1);
    }

    setBootstrapSearchCompleted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    preferencesLoaded,
    bootstrapSearchCompleted,
    hasRegisteredBusinessCnpj,
    hasSavedPreferenceSignal,
    restoredSearchState
  ]);

  useEffect(() => {
    const shouldSearchCities = filterMode === "cidade" && /^[A-Z]{2}$/.test(uf.trim().toUpperCase());

    if (!shouldSearchCities) {
      setCitySuggestions([]);
      return;
    }

    void loadCities(uf);
  }, [filterMode, uf]);

  async function loadStates() {
    try {
      const result = await fetch("/api/locations/states", {
        method: "GET"
      });

      if (!result.ok) {
        return;
      }

      const payload = (await result.json()) as { states?: BrazilState[] };
      setStates(payload.states ?? []);
    } catch {
      // keep state list empty on network failure
    }
  }

  async function loadCities(currentUf: string) {
    if (!/^[A-Z]{2}$/.test(currentUf.trim().toUpperCase())) {
      setCitySuggestions([]);
      return;
    }

    setIsLoadingCities(true);
    try {
      const params = new URLSearchParams({
        uf: currentUf.trim().toUpperCase()
      });
      const result = await fetch(`/api/locations/cities?${params.toString()}`, {
        method: "GET"
      });

      if (!result.ok) {
        setCitySuggestions([]);
        return;
      }

      const payload = (await result.json()) as { cities?: string[] };
      setCitySuggestions(payload.cities ?? []);
    } catch {
      setCitySuggestions([]);
    } finally {
      setIsLoadingCities(false);
    }
  }

  async function loadUserPreferences() {
    try {
      const result = await fetch("/api/radar/preferences", {
        method: "GET",
        cache: "no-store"
      });

      if (!result.ok) {
        setPreferencesLoaded(true);
        return;
      }

      const payload = (await result.json()) as RadarPreferencesPayload;
      const data = payload.preferences;
      const normalized = normalizeRadarPreferences(data);
      setPreferences(normalized);
      persistPreferencesLocally(normalized);
      setBusinessProfile(payload.businessProfile ?? null);

      if (payload.businessProfile?.cnpj) {
        setMagicCnpj(formatCnpj(payload.businessProfile.cnpj));
      }
    } catch {
      // keep defaults
    } finally {
      setPreferencesLoaded(true);
    }
  }

  function persistPreferencesLocally(next: RadarPreferences) {
    try {
      window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  }

  function handleChangeViewMode(nextMode: RadarViewMode) {
    setViewMode(nextMode);

    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode);
    } catch {
      // ignore storage failures
    }
  }

  function buildCurrentSnapshot(
    mode: FilterMode,
    overrides?: Partial<RadarSearchSnapshot>
  ): RadarSearchSnapshot {
    const snapshot: RadarSearchSnapshot = {
      query: query.trim(),
      uf: uf.trim().toUpperCase(),
      city: city.trim(),
      modality: modality.trim(),
      daysBack: daysBack.trim() || String(RADAR_DEFAULT_DAYS_BACK),
      codigoModoDisputa: codigoModoDisputa.trim(),
      cnpj: cnpj.trim(),
      codigoUnidadeAdministrativa: codigoUnidadeAdministrativa.trim(),
      idUsuario: idUsuario.trim(),
      somenteAbertas,
      ufs: [],
      modalities: []
    };

    if (mode === "preferencias") {
      snapshot.query = preferences.keywords.trim();
      snapshot.city = preferences.city.trim();
      snapshot.daysBack = String(preferences.daysBack || RADAR_DEFAULT_DAYS_BACK);
      snapshot.ufs = preferences.ufs.map((value) => value.trim().toUpperCase()).filter(Boolean);
      snapshot.modalities = preferences.modalities.map((value) => value.trim()).filter(Boolean);
      snapshot.uf = "";
      snapshot.modality = "";
    }

    return {
      ...snapshot,
      ...overrides,
      ufs: overrides?.ufs ?? snapshot.ufs,
      modalities: overrides?.modalities ?? snapshot.modalities
    };
  }

  function persistRadarSearchState(
    mode: FilterMode,
    snapshot: RadarSearchSnapshot,
    selectedPage: number
  ) {
    if (mode === "favoritos") {
      return;
    }

    try {
      window.localStorage.setItem(
        SEARCH_STATE_STORAGE_KEY,
        JSON.stringify({
          ...snapshot,
          filterMode: mode,
          page: selectedPage
        })
      );
    } catch {
      // ignore local storage errors
    }
  }

  function persistRadarSearchResponse(
    mode: FilterMode,
    snapshot: RadarSearchSnapshot,
    selectedPage: number,
    payload: RadarSearchResponse
  ) {
    if (mode === "favoritos") {
      return;
    }

    try {
      window.localStorage.setItem(
        SEARCH_RESPONSE_STORAGE_KEY,
        JSON.stringify({
          searchKey: createRadarSearchCacheKey(mode, snapshot, selectedPage),
          savedAt: new Date().toISOString(),
          response: payload
        })
      );
    } catch {
      // ignore local storage errors
    }
  }

  function readCachedRadarSearchResponse(
    mode: FilterMode,
    snapshot: RadarSearchSnapshot,
    selectedPage: number
  ) {
    if (mode === "favoritos") {
      return null;
    }

    try {
      const rawCachedResponse = window.localStorage.getItem(SEARCH_RESPONSE_STORAGE_KEY);
      const cachedResponse = rawCachedResponse
        ? normalizeStoredRadarResponseCache(JSON.parse(rawCachedResponse))
        : null;
      const cacheKey = createRadarSearchCacheKey(mode, snapshot, selectedPage);

      if (cachedResponse?.searchKey !== cacheKey) {
        return null;
      }

      return cachedResponse;
    } catch {
      return null;
    }
  }

  function fetchRadarData(
    customPage?: number,
    overrides?: Partial<RadarSearchSnapshot> & { filterMode?: FilterMode }
  ) {
    setError(null);
    setNotice(null);
    setAiSearchSummary(null);
    setAiSearchSignals([]);

    const selectedPage = customPage ?? page;
    const mode = overrides?.filterMode ?? filterMode;
    const snapshot = buildCurrentSnapshot(mode, overrides);
    const params = new URLSearchParams();
    persistRadarSearchState(mode, snapshot, selectedPage);

    if (snapshot.query) {
      params.set("query", snapshot.query);
    }

    if (snapshot.ufs.length > 0) {
      for (const selectedUf of snapshot.ufs) {
        params.append("uf", selectedUf);
      }
    } else {
      const includeUfFilter = mode === "estado" || mode === "cidade";
      if (includeUfFilter && snapshot.uf) {
        params.set("uf", snapshot.uf);
      }
    }

    const includeCityFilter = mode === "cidade" || mode === "preferencias";
    if (includeCityFilter && snapshot.city) {
      params.set("city", snapshot.city);
    }

    if (snapshot.modalities.length > 0) {
      for (const selectedModality of snapshot.modalities) {
        params.append("modality", selectedModality);
      }
    } else {
      const includeModalityFilter = mode === "modalidade";
      if (includeModalityFilter && snapshot.modality) {
        params.set("modality", snapshot.modality);
      }
    }

    if (snapshot.codigoModoDisputa) {
      params.set("codigoModoDisputa", snapshot.codigoModoDisputa);
    }

    if (snapshot.cnpj) {
      params.set("cnpj", snapshot.cnpj);
    }

    if (snapshot.codigoUnidadeAdministrativa) {
      params.set("codigoUnidadeAdministrativa", snapshot.codigoUnidadeAdministrativa);
    }

    if (snapshot.idUsuario) {
      params.set("idUsuario", snapshot.idUsuario);
    }

    params.set("somenteAbertas", snapshot.somenteAbertas ? "1" : "0");
    params.set("daysBack", snapshot.daysBack);
    params.set("page", String(selectedPage));
    params.set("pageSize", mode === "top50" ? "50" : String(RADAR_SEARCH_PAGE_SIZE));

    const cachedResponse = readCachedRadarSearchResponse(mode, snapshot, selectedPage);
    if (cachedResponse && isFreshRadarResponseCache(cachedResponse)) {
      setResponse(cachedResponse.response);
      const aiFeedback = summarizeRadarAiFeedback(cachedResponse.response.ai);
      setAiSearchSummary(aiFeedback.summary);
      setAiSearchSignals(aiFeedback.signals);
    }

    startTransition(async () => {
      try {
        const result = await fetch(`/api/radar/opportunities?${params.toString()}`, {
          method: "GET"
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as { error?: string } | null;
          setError(payload?.error ?? "Falha ao carregar licitacoes do Radar.");
          setAiSearchSummary(null);
          setAiSearchSignals([]);
          return;
        }

        const payload = (await result.json()) as RadarSearchResponse;
        setResponse(payload);
        persistRadarSearchResponse(mode, snapshot, selectedPage, payload);
        setRotationOffset(Math.floor(Math.random() * 10_000));
        const aiFeedback = summarizeRadarAiFeedback(payload.ai);
        setAiSearchSummary(aiFeedback.summary);
        setAiSearchSignals(aiFeedback.signals);
      } catch {
        if (cachedResponse) {
          setResponse(cachedResponse.response);
          const aiFeedback = summarizeRadarAiFeedback(cachedResponse.response.ai);
          setAiSearchSummary(aiFeedback.summary);
          setAiSearchSignals(aiFeedback.signals);
          setNotice("Mostrando resultado salvo localmente enquanto a base oficial nao responde.");
          return;
        }

        setError("Falha de comunicacao ao buscar licitacoes na base oficial.");
        setAiSearchSummary(null);
        setAiSearchSignals([]);
      }
    });
  }

  function submitRadarSearch() {
    setQuickPreset("all");

    if (filterMode === "favoritos") {
      const nextMode: FilterMode = "estado";
      setFilterMode(nextMode);
      setResultScope("all");
      setPage(1);
      fetchRadarData(1, { filterMode: nextMode });
      return;
    }

    if (filterMode === "preferencias") {
      const hasManualQuery = query.trim().length > 0;
      if (hasManualQuery) {
        const nextMode: FilterMode = "estado";
        setFilterMode(nextMode);
        setResultScope("all");
        setPage(1);
        fetchRadarData(1, { filterMode: nextMode });
        return;
      }

      setResultScope("all");
      applyPreferencesSearch();
      return;
    }

    setResultScope("all");
    setPage(1);
    fetchRadarData(1);
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitRadarSearch();
  }

  function clearRadarFilters() {
    const nextMode: FilterMode = "estado";
    const nextDaysBack = String(RADAR_DEFAULT_DAYS_BACK);

    setQuery("");
    setUf("");
    setCity("");
    setModality("");
    setQuickPreset("all");
    setResultScope("all");
    setSortBy("relevance");
    setFilterMode(nextMode);
    setPage(1);
    fetchRadarData(1, {
      filterMode: nextMode,
      query: "",
      uf: "",
      city: "",
      modality: "",
      daysBack: nextDaysBack,
      ufs: [],
      modalities: []
    });
  }

  function updateFavorites(next: Record<string, RadarOpportunity>) {
    setFavorites(next);

    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  }

  function updateRejected(next: Record<string, RadarOpportunity>) {
    setRejected(next);

    try {
      window.localStorage.setItem(REJECTED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  }

  function toggleFavorite(item: RadarOpportunity) {
    if (rejected[item.numeroControlePncp]) {
      return;
    }

    const next = { ...favorites };

    if (next[item.numeroControlePncp]) {
      delete next[item.numeroControlePncp];
    } else {
      next[item.numeroControlePncp] = item;
    }

    updateFavorites(next);
  }

  function isFavorite(control: string) {
    return Boolean(favorites[control]);
  }

  function toggleRejected(item: RadarOpportunity) {
    const next = { ...rejected };

    if (next[item.numeroControlePncp]) {
      delete next[item.numeroControlePncp];
      updateRejected(next);
      return;
    }

    next[item.numeroControlePncp] = item;
    updateRejected(next);

    if (favorites[item.numeroControlePncp]) {
      const nextFavorites = { ...favorites };
      delete nextFavorites[item.numeroControlePncp];
      updateFavorites(nextFavorites);
    }
  }

  function isRejected(control: string) {
    return Boolean(rejected[control]);
  }

  function handleSelectMode(mode: FilterMode) {
    setImportError(null);
    setError(null);
    setNotice(null);
    setAiSearchSummary(null);
    setAiSearchSignals([]);
    setFilterMode(mode);
    setQuickPreset("all");
    setPage(1);

    if (mode === "favoritos") {
      setResultScope("saved");
    }

    if (mode === "preferencias") {
      if (preferencesLoaded) {
        applyPreferencesSearch();
      } else {
        void loadUserPreferences().then(() => {
          applyPreferencesSearch();
        });
      }
    }
  }

  function togglePreferenceUf(selectedUf: string) {
    setPreferences((current) => {
      const exists = current.ufs.includes(selectedUf);
      return {
        ...current,
        ufs: exists
          ? current.ufs.filter((value) => value !== selectedUf)
          : [...current.ufs, selectedUf]
      };
    });
  }

  function togglePreferenceModality(selectedModality: string) {
    setPreferences((current) => {
      const exists = current.modalities.includes(selectedModality);
      return {
        ...current,
        modalities: exists
          ? current.modalities.filter((value) => value !== selectedModality)
          : [...current.modalities, selectedModality]
      };
    });
  }

  function applyPreferencesSearch() {
    if (!preferencesLoaded) {
      setNotice("Carregando preferencias salvas...");
      return;
    }

    setResultScope("all");
    setQuickPreset("all");
    setPage(1);
    fetchRadarData(1, { filterMode: "preferencias" });
  }

  function savePreferences() {
    startSavingPreferences(async () => {
      try {
        const result = await fetch("/api/radar/preferences", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            keywords: preferences.keywords,
            ufs: preferences.ufs,
            modalities: preferences.modalities,
            city: preferences.city,
            daysBack: Number(preferences.daysBack)
          })
        });

        const payload = (await result.json().catch(() => null)) as
          | { error?: string; preferences?: Partial<RadarPreferences> }
          | null;

        if (!result.ok) {
          setError(payload?.error ?? "Falha ao salvar preferencias.");
          return;
        }

        const normalized = normalizeRadarPreferences(payload?.preferences ?? preferences);
        setPreferences(normalized);
        persistPreferencesLocally(normalized);
        setNotice("Preferencias salvas para este usuario.");
      } catch {
        const normalized = normalizeRadarPreferences(preferences);
        setPreferences(normalized);
        persistPreferencesLocally(normalized);
        setNotice("Preferencias salvas neste navegador. Sincronizacao com servidor indisponivel.");
      }
    });
  }

  function applyMagicPreferences(
    autoSearch: boolean,
    options?: {
      silent?: boolean;
      keepCurrentMode?: boolean;
      onSuccess?: () => void;
    }
  ) {
    const trimmedCnpj = magicCnpj.trim();
    const normalizedInputCnpj = normalizeCnpj(trimmedCnpj);

    const setMagicError = (message: string) => {
      if (showCnpjOnboarding) {
        setOnboardingError(message);
      }
      setError(message);
    };

    if (!trimmedCnpj) {
      setMagicError("Informe um CNPJ para gerar preferencias por CNAE.");
      return;
    }

    if (normalizedInputCnpj.length !== 14 || !isValidCnpj(normalizedInputCnpj)) {
      setMagicError("Informe um CNPJ valido com 14 digitos para continuar.");
      return;
    }

    setOnboardingError(null);
    setError(null);
    if (!options?.silent) {
      setNotice(null);
    }
    setAiSearchSummary(null);
    setAiSearchSignals([]);

    startApplyingMagicPreferences(async () => {
      try {
        const requestPreferences = normalizeRadarPreferences(preferences);
        const result = await fetch("/api/radar/preferences/magic", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            cnpj: normalizedInputCnpj,
            apply: true,
            daysBack: requestPreferences.daysBack
          })
        });

        const payload = (await result.json().catch(() => null)) as RadarMagicResponse | null;
        if (!result.ok) {
          setMagicError(payload?.error ?? "Falha ao gerar preferencias por CNPJ.");
          return;
        }

        const normalized = normalizeRadarPreferences(payload?.preferences ?? defaultPreferences);
        setPreferences(normalized);
        persistPreferencesLocally(normalized);
        setPreferencesLoaded(true);
        setBusinessProfile(payload?.businessProfile ?? null);

        if (payload?.businessProfile?.cnpj) {
          setMagicCnpj(formatCnpj(payload.businessProfile.cnpj));
        }

        const previewTotal = payload?.preview?.total ?? 0;
        if (!options?.silent) {
          setNotice(
            previewTotal > 0
              ? `Preferencias por CNAE aplicadas. ${previewTotal} licitacoes encontradas na base atual.`
              : "Preferencias por CNAE aplicadas. Ajuste filtros para ampliar o resultado."
          );
        }

        if (autoSearch) {
          if (!options?.keepCurrentMode) {
            setFilterMode("preferencias");
          }
          setResultScope("all");
          setQuickPreset("all");
          setPage(1);
          fetchRadarData(1, {
            filterMode: "preferencias",
            query: normalized.keywords,
            city: normalized.city,
            daysBack: String(normalized.daysBack),
            ufs: normalized.ufs,
            modalities: normalized.modalities
          });
        }

        setBootstrapSearchCompleted(true);
        options?.onSuccess?.();
      } catch {
        setMagicError("Falha de comunicacao ao aplicar preferencias por CNPJ.");
      }
    });
  }

  function showToast(message: string) {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current));
    }, 2600);
  }

  function handleImport(item: RadarOpportunity, options?: { reanalyze?: boolean }) {
    const control = item.numeroControlePncp;
    if (importingControls[control]) {
      return;
    }

    setImportError(null);
    setImportExperience({
      control,
      title: formatRadarEditalReference(item),
      stage: "importing"
    });
    setImportingControls((current) => ({
      ...current,
      [control]: true
    }));

    (async () => {
      try {
        const result = await fetch("/api/analysis/start", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            editalId: control,
            reanalyze: Boolean(options?.reanalyze)
          })
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as
            | { error?: string; details?: unknown }
            | null;
          const message = formatStartAnalysisError(payload);
          setImportError(message);
          showToast(message);
          setImportExperience((current) =>
            current?.control === control ? { ...current, stage: "error" } : current
          );
          window.setTimeout(() => {
            setImportExperience((current) => (current?.control === control ? null : current));
          }, 1700);
          return;
        }

        const payload = (await result.json()) as {
          editalId: string;
          analysisId: string | null;
          status: AnalysisPipelineStatus;
          message?: string;
        };
        setAnalysisPipelineState((current) => ({
          ...current,
          [control]: {
            status: payload.status,
            analysisId: payload.analysisId
          }
        }));
        setImportExperience((current) =>
          current?.control === control ? { ...current, stage: "success" } : current
        );
        showToast(payload.message ?? "Edital enviado para análise");
        await pause(240);
        window.setTimeout(() => {
          setImportExperience((current) => (current?.control === control ? null : current));
        }, 900);
        router.refresh();
      } catch {
        const message = "Falha de comunicacao ao enviar edital para analise.";
        setImportError(message);
        showToast(message);
        setImportExperience((current) =>
          current?.control === control ? { ...current, stage: "error" } : current
        );
        window.setTimeout(() => {
          setImportExperience((current) => (current?.control === control ? null : current));
        }, 1700);
      } finally {
        setImportingControls((current) => {
          if (!current[control]) {
            return current;
          }

          const next = { ...current };
          delete next[control];
          return next;
        });
      }
    })();
  }

  async function handleAddToAgenda(item: RadarOpportunity) {
    const control = item.numeroControlePncp;
    if (addingAgendaControls[control]) {
      return;
    }

    setAddingAgendaControls((current) => ({
      ...current,
      [control]: true
    }));

    try {
      const response = await fetch("/api/agenda", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          opportunityId: control,
          createdFrom: "radar"
        })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        showToast(payload?.error ?? "Falha ao adicionar na agenda.");
        return;
      }

      showToast("Oportunidade adicionada na agenda.");
    } catch {
      showToast("Falha de comunicacao com a agenda.");
    } finally {
      setAddingAgendaControls((current) => {
        if (!current[control]) {
          return current;
        }

        const next = { ...current };
        delete next[control];
        return next;
      });
    }
  }

  const resultScopeTabs: Array<{
    key: RadarResultScope;
    label: string;
    count: number;
    countLabel: string;
  }> = [
    { key: "all", label: "Todas", count: allItemsTotal, countLabel: String(allItemsTotal) },
    { key: "saved", label: "Salvas", count: savedItems.length, countLabel: String(savedItems.length) },
    {
      key: "rejected",
      label: "Rejeitadas",
      count: rejectedItems.length,
      countLabel: String(rejectedItems.length)
    }
  ];
  const quickPresetTabs: Array<{ key: RadarQuickPreset; label: string; count: number }> = [
    { key: "all", label: "Tudo", count: quickPresetCounts.all },
    { key: "open", label: "Em prazo", count: quickPresetCounts.open },
    { key: "critical", label: "Ate 48h", count: quickPresetCounts.critical },
    { key: "prioritize_ai", label: "Priorizar IA", count: quickPresetCounts.prioritize_ai },
    { key: "analyze_ai", label: "Analisar IA", count: quickPresetCounts.analyze_ai },
    { key: "risk_ai", label: "Risco IA", count: quickPresetCounts.risk_ai },
    {
      key: "high_confidence_ai",
      label: "Alta confianca IA",
      count: quickPresetCounts.high_confidence_ai
    },
    { key: "high_value", label: "Alto valor", count: quickPresetCounts.high_value },
    { key: "without_value", label: "Sem valor", count: quickPresetCounts.without_value }
  ];
  const onboardingSteps = [
    "Validando CNPJ",
    "Buscando dados da empresa",
    "Lendo CNAEs e gerando palavras-chave",
    "Salvando preferencias automaticamente"
  ];
  const visibleResultScopeTabs = showAdvancedControls
    ? resultScopeTabs
    : resultScopeTabs.filter((tab) => tab.key !== "rejected" || resultScope === "rejected");
  const visibleQuickPresetTabs = showAdvancedControls
    ? quickPresetTabs
    : quickPresetTabs.filter(
        (tab) =>
          tab.key === quickPreset ||
          tab.key === "all" ||
          tab.key === "open" ||
          tab.key === "critical" ||
          tab.key === "prioritize_ai" ||
          tab.key === "analyze_ai" ||
          tab.key === "risk_ai"
      );
  const visibleSortOptions = showAdvancedControls
    ? radarSortOptions
    : radarSortOptions.filter(
        (option) =>
          option.value === sortBy ||
          option.value === "relevance" ||
          option.value === "decision_confidence" ||
          option.value === "opening_soon" ||
          option.value === "highest_value"
      );
  const onboardingCompleted = cnpjProgressStep >= onboardingSteps.length + 1;
  const onboardingProgressPercent = onboardingCompleted
    ? 100
    : cnpjProgressStep > 0
      ? Math.min(92, cnpjProgressStep * 24)
      : 0;
  const statusCounts = useMemo(() => {
    const counts = {
      good: 0,
      analyze: 0,
      risk: 0
    };

    for (const item of visibleItems) {
      const status = resolveOpportunityCardStatus(item, computeOpportunityRiskSignal(item).level);

      if (status.label === "Boa oportunidade") {
        counts.good += 1;
      } else if (status.label === "Risco alto") {
        counts.risk += 1;
      } else {
        counts.analyze += 1;
      }
    }

    return counts;
  }, [visibleItems]);
  const potentialCount = statusCounts.good + statusCounts.analyze;
  const dashboardTabs = [
    {
      label: "Todos na página",
      count: visibleItems.length,
      countLabel: String(visibleItems.length),
      active: resultScope === "all" && quickPreset === "all",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("all");
      }
    },
    {
      label: "Boas na página",
      count: statusCounts.good,
      countLabel: String(statusCounts.good),
      active: resultScope === "all" && quickPreset === "prioritize_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("prioritize_ai");
      }
    },
    {
      label: "Vale analisar na página",
      count: statusCounts.analyze,
      countLabel: String(statusCounts.analyze),
      active: resultScope === "all" && quickPreset === "analyze_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("analyze_ai");
      }
    },
    {
      label: "Risco alto na página",
      count: statusCounts.risk,
      countLabel: String(statusCounts.risk),
      active: resultScope === "all" && quickPreset === "risk_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("risk_ai");
      }
    },
    {
      label: "Favoritos",
      count: savedItems.length,
      countLabel: String(savedItems.length),
      active: resultScope === "saved",
      onClick: () => setResultScope("saved")
    }
  ];
  const handleChangeResultsPage = (nextPage: number) => {
    const safePage = Math.min(totalPages, Math.max(1, nextPage));

    setPage(safePage);
    window.requestAnimationFrame(() => {
      document
        .getElementById("radar-results-start")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <>
      <div className="min-h-screen rounded-none bg-[#07111F] p-4 text-white shadow-[0_24px_80px_-48px_rgba(2,6,23,0.9)] sm:rounded-[28px] sm:p-6">
        <header className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-400 text-lg font-black text-slate-950">
              L
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-300">
                Licitacheck
              </p>
              <h1 className="text-xl font-semibold tracking-tight text-white sm:text-3xl">
                Painel de oportunidades
              </h1>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            {/* Search — full width on mobile, fixed on sm+ */}
            <div className="relative min-w-0 w-full sm:w-80 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                aria-label="Buscar oportunidades"
                className="h-11 rounded-2xl border-white/10 bg-white/8 pl-9 pr-12 text-white placeholder:text-slate-400 focus:border-emerald-300/50"
                placeholder="Buscar por objeto, órgão ou palavra-chave"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitRadarSearch();
                  }
                }}
              />
              <button
                type="button"
                aria-label="Aplicar busca por palavra-chave"
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl bg-emerald-400 text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isPending}
                onClick={submitRadarSearch}
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              </button>
            </div>
            {/* Action row — wraps naturally on small screens */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14"
                onClick={() => setShowAdvancedControls((current) => !current)}
              >
                <SlidersHorizontal className="mr-2 h-4 w-4" />
                Filtros
              </Button>
              <Button asChild className="h-11 rounded-2xl bg-emerald-400 px-5 text-slate-950 hover:bg-emerald-300">
                <Link href={"/opportunities/new" as Route}>Analisar novo edital</Link>
              </Button>
              {/* Bell and account links hidden on mobile — already in app header/sidebar */}
              <Link
                href={"/notifications" as Route}
                aria-label="Abrir notificações"
                className="hidden h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/8 text-slate-200 transition hover:bg-white/14 sm:flex"
              >
                <Bell className="h-4 w-4" />
              </Link>
              <Link
                href={"/account" as Route}
                aria-label="Abrir minha conta"
                className="hidden h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/8 text-slate-200 transition hover:bg-white/14 sm:flex"
              >
                <UserCircle className="h-5 w-5" />
              </Link>
            </div>
          </div>
        </header>

        <div className="mt-5 rounded-3xl border border-emerald-300/20 bg-emerald-300/10 px-5 py-4">
          <p className="text-lg font-semibold text-white">
            Nesta página você tem <span className="text-emerald-300">{potentialCount}</span> oportunidades com potencial real
          </p>
          <p className="mt-1 text-sm text-slate-300">
            Esse resumo considera os itens exibidos agora. O total geral da busca aparece separado logo abaixo.
          </p>
        </div>

        <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {isPending ? (
            <>
              <DashboardMetricSkeleton />
              <DashboardMetricSkeleton />
              <DashboardMetricSkeleton />
              <DashboardMetricSkeleton />
              <DashboardMetricSkeleton />
            </>
          ) : (
            <>
              <DashboardMetric label="Exibidas nesta página" value={String(renderedCount)} icon={Search} />
              <DashboardMetric label="Total encontrado" value={String(visibleTotal)} icon={Search} />
              <DashboardMetric label="Boas nesta página" value={String(statusCounts.good)} tone="success" icon={CheckCircle2} />
              <DashboardMetric label="Vale analisar nesta página" value={String(statusCounts.analyze)} tone="warning" icon={AlertTriangle} />
              <DashboardMetric label="Risco alto nesta página" value={String(statusCounts.risk)} tone="danger" icon={ShieldAlert} />
            </>
          )}
        </section>

        <section className="mt-5 rounded-3xl border border-white/10 bg-white/[0.06] p-4">
          <div className="flex flex-wrap items-end gap-3">
            <FilterSelect
              label="Modalidade"
              value={modality}
              onChange={(value) => {
                setFilterMode("modalidade");
                setModality(value);
              }}
              options={[{ value: "", label: "Todas" }, ...radarModalityOptions.map((option) => ({ value: option, label: option }))]}
            />
            <FilterSelect
              label="Localização"
              value={uf}
              onChange={(value) => {
                setFilterMode(city ? "cidade" : "estado");
                setUf(value);
              }}
              options={[{ value: "", label: "Todos" }, ...states.map((state) => ({ value: state.uf, label: state.uf }))]}
            />
            <div className="min-w-40 flex-1">
              <label className="text-xs font-medium text-slate-400">Cidade</label>
              <Input
                className="mt-1 h-10 rounded-2xl border-white/10 bg-slate-950/40 text-white placeholder:text-slate-500"
                placeholder="Todas"
                value={city}
                onChange={(event) => {
                  setFilterMode("cidade");
                  setCity(event.target.value);
                }}
              />
            </div>
            <FilterSelect
              label="Faixa de valor"
              value={quickPreset === "high_value" ? "high_value" : ""}
              onChange={(value) => setQuickPreset(value === "high_value" ? "high_value" : "all")}
              options={[
                { value: "", label: "Todas" },
                { value: "high_value", label: "Alto valor" }
              ]}
            />
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14"
              onClick={() => setShowAdvancedControls((current) => !current)}
            >
              <SlidersHorizontal className="mr-2 h-4 w-4" />
              Mais filtros
            </Button>
          </div>
          {showAdvancedControls ? (
            <div className="mt-4 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2 md:grid-cols-4">
              <FilterSelect
                label="Distância"
                value={sortBy === "nearest" ? "nearest" : ""}
                onChange={(value) => value && setSortBy("nearest")}
                options={[
                  { value: "", label: "Qualquer" },
                  { value: "nearest", label: "Mais próximas" }
                ]}
              />
              <FilterSelect
                label="Prazo"
                value={quickPreset === "critical" ? "critical" : quickPreset === "open" ? "open" : ""}
                onChange={(value) => setQuickPreset((value || "all") as RadarQuickPreset)}
                options={[
                  { value: "", label: "Todos" },
                  { value: "open", label: "Em aberto" },
                  { value: "critical", label: "Até 48h" }
                ]}
              />
              <FilterSelect
                label="Risco"
                value={quickPreset === "risk_ai" ? "risk_ai" : quickPreset === "critical" ? "critical" : ""}
                onChange={(value) => setQuickPreset((value || "all") as RadarQuickPreset)}
                options={[
                  { value: "", label: "Todos" },
                  { value: "risk_ai", label: "Risco alto" },
                  { value: "critical", label: "Prazo ate 48h" }
                ]}
              />
              <FilterSelect
                label="Aderência"
                value={quickPreset === "prioritize_ai" ? "prioritize_ai" : quickPreset === "analyze_ai" ? "analyze_ai" : ""}
                onChange={(value) => setQuickPreset((value || "all") as RadarQuickPreset)}
                options={[
                  { value: "", label: "Todas" },
                  { value: "prioritize_ai", label: "Boa oportunidade" },
                  { value: "analyze_ai", label: "Vale analisar" },
                  { value: "risk_ai", label: "Risco alto" }
                ]}
              />
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" className="rounded-2xl" onClick={submitRadarSearch} disabled={isPending}>
              {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
              Buscar
            </Button>
            <Button type="button" size="sm" variant={sortBy === "highest_value" ? "default" : "outline"} className="rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14" onClick={() => setSortBy("highest_value")}>
              Ordenar por valor
            </Button>
            <Button type="button" size="sm" variant={sortBy === "opening_soon" ? "default" : "outline"} className="rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14" onClick={() => setSortBy("opening_soon")}>
              Ordenar por prazo
            </Button>
            <Button type="button" size="sm" variant={sortBy === "decision_confidence" ? "default" : "outline"} className="rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14" onClick={() => setSortBy("decision_confidence")}>
              Ordenar por prioridade
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="rounded-2xl text-slate-300 hover:bg-white/10 hover:text-white"
              onClick={clearRadarFilters}
            >
              Limpar filtros
            </Button>
            <Button type="button" size="sm" variant="ghost" className="rounded-2xl text-emerald-200 hover:bg-emerald-400/10 hover:text-emerald-100" onClick={savePreferences}>
              Salvar filtro
            </Button>
          </div>
        </section>

        <section className="mt-5">
          <div className="min-w-0">
            <div
              id="radar-results-start"
              className="mb-4 flex flex-col gap-3 rounded-3xl border border-white/10 bg-white/[0.04] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex gap-2 overflow-x-auto">
                {dashboardTabs.map((tab) => (
                  <button
                    key={tab.label}
                    type="button"
                    onClick={tab.onClick}
                    className={cn(
                      "whitespace-nowrap rounded-2xl px-4 py-2 text-sm font-medium transition",
                      tab.active ? "bg-emerald-300 text-slate-950 shadow-[0_10px_30px_-18px_rgba(110,231,183,0.9)]" : "text-slate-300 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    {tab.label} <span className={cn("ml-1", tab.active ? "text-slate-700" : "text-slate-500")}>({tab.countLabel})</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {canPaginateResults ? (
                  <RadarPaginationControls
                    currentPage={response.page}
                    totalPages={totalPages}
                    isPending={isPending}
                    onPageChange={handleChangeResultsPage}
                  />
                ) : null}
                <button
                  type="button"
                  aria-label="Ver em grade"
                  className={cn("rounded-xl p-2 transition", viewMode === "grid" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10")}
                  onClick={() => handleChangeViewMode("grid")}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Ver em lista"
                  className={cn("rounded-xl p-2 transition", viewMode === "list" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10")}
                  onClick={() => handleChangeViewMode("list")}
                >
                  <Rows3 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isPending ? (
              <div className={cn("gap-4", viewMode === "grid" ? "grid md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" : "flex flex-col")}>
                {Array.from({ length: 12 }).map((_, index) => (
                  <div key={index} className="h-64 animate-pulse rounded-3xl border border-white/10 bg-white/[0.06]" />
                ))}
              </div>
            ) : renderItems.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
                  <Filter className="h-5 w-5 text-slate-300" />
                </div>
                <h2 className="mt-4 text-xl font-semibold text-white">Nenhuma oportunidade encontrada</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">
                  Amplie os filtros ou tente outra busca.
                </p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
                  <p className="text-sm text-slate-300">
                    Exibindo <span className="font-semibold text-white">{renderedCount}</span> de{" "}
                    <span className="font-semibold text-white">{visibleTotal}</span> oportunidades encontradas.
                  </p>
                </div>
                <div className={cn("gap-4", viewMode === "grid" ? "grid sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" : "flex flex-col")}>
                  {renderItems.map((item) => {
                  const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
                  const safeProcessUrl = normalizeSafeExternalUrl(item.processUrl);
                  const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
                  const riskSignal = computeOpportunityRiskSignal(item);
                  const statusSignal = resolveOpportunityCardStatus(item, riskSignal.level);
                  const decisionReason =
                    item.decisionReasons?.[0]?.trim() ||
                    item.historySignalReasons?.[0]?.trim() ||
                    item.aiRelevanceJustification?.trim() ||
                    item.profileFitReasons?.[0]?.trim() ||
                    defaultOpportunityInsight(item, statusSignal.label);
                  const editalReference = formatRadarEditalReference(item);
                  const isFavoriteItem = isFavorite(item.numeroControlePncp);
                  const isRejectedItem = isRejected(item.numeroControlePncp);
                  const isAddingToAgenda = Boolean(addingAgendaControls[item.numeroControlePncp]);
                  const pipelineState =
                    analysisPipelineState[item.numeroControlePncp] ??
                    ({
                      status: item.analysisStatus ?? "NOT_ANALYZED",
                      analysisId: item.analysisId ?? null
                    } satisfies AnalysisPipelineState);
                  const isStartingAnalysis = Boolean(importingControls[item.numeroControlePncp]);

                  if (!safePncpUrl) {
                    return null;
                  }

                    return (
                      <article
                        key={item.numeroControlePncp}
                        className="group rounded-3xl border border-white/10 bg-[#0B1728] p-5 shadow-[0_20px_50px_-34px_rgba(0,0,0,0.9)] transition hover:-translate-y-1 hover:border-emerald-300/30 hover:bg-[#0E1C31]"
                        style={opportunityCardRenderStyle}
                      >
                      <div className="flex items-start justify-between gap-3">
                        <p className="line-clamp-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                          {(item.modality ?? "Modalidade não informada").toUpperCase()} • {editalReference}
                        </p>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={isFavoriteItem ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                            disabled={isRejectedItem}
                            className={cn(
                              "flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 transition",
                              isFavoriteItem ? "bg-amber-300/15 text-amber-300" : "text-slate-400 hover:bg-white/10 hover:text-white"
                            )}
                            onClick={() => toggleFavorite(item)}
                          >
                            <Star className={cn("h-4 w-4", isFavoriteItem && "fill-amber-300")} />
                          </button>
                          <OpportunityCardMenu
                            detailHref={detailHref}
                            pncpUrl={safePncpUrl}
                            processUrl={safeProcessUrl}
                            isFavorite={isFavoriteItem}
                            isRejected={isRejectedItem}
                            onOpenDetail={() => cacheRadarDetailSnapshot(item)}
                            onAddToAgenda={() => void handleAddToAgenda(item)}
                            onToggleFavorite={() => toggleFavorite(item)}
                            onToggleRejected={() => toggleRejected(item)}
                            isAddingToAgenda={isAddingToAgenda}
                          />
                        </div>
                      </div>
                      <Link
                        href={detailHref}
                        className="mt-4 block line-clamp-2 text-lg font-semibold leading-6 text-white transition hover:text-emerald-200"
                        onClick={() => cacheRadarDetailSnapshot(item)}
                      >
                        {formatRadarCardObject(item)}
                      </Link>
                      <div className="mt-4">
                        <p className="text-2xl font-bold text-emerald-300">{formatCurrency(item.estimatedValue)}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-300">
                          <MapPin className="h-4 w-4 text-slate-500" />
                          <span>{formatLocation(item.city, item.uf)}</span>
                          {typeof item.distanceFromReferenceKm === "number" ? (
                            <span className="text-slate-500">• {formatDistanceKm(item.distanceFromReferenceKm)}</span>
                          ) : null}
                        </div>
                      </div>
                      {item.normalizedItemCount > 0 ? (
                        <div className="mt-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-300">
                          <p>{formatInteger(item.normalizedItemCount)} itens identificados</p>
                          <p className="mt-1">
                            Valor estimado dos itens: {formatCurrency(item.normalizedItemsEstimatedTotalValue)}
                          </p>
                          <p className="mt-1">Dados dos itens: {formatItemQuality(item.normalizedItemsQuality)}</p>
                        </div>
                      ) : null}
                      <div className="mt-4 flex items-center justify-between gap-3">
                        <SignalBadge label={statusSignal.label} tone={statusSignal.tone} />
                        <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                          <Clock3 className="h-3.5 w-3.5" />
                          {formatOpportunityDeadlineLabel(item)}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <SignalBadge label={formatOpportunitySource(item.source ?? "PNCP")} tone="neutral" />
                        <SignalBadge
                          label={formatOpportunityConfidence(item.confidence ?? "HIGH")}
                          tone={resolveConfidenceTone(item.confidence ?? "HIGH")}
                        />
                        <SignalBadge
                          label={formatEditalAvailability(item.editalAvailable !== false)}
                          tone={item.editalAvailable !== false ? "success" : "warning"}
                        />
                        {item.duplicateCandidate ? (
                          <SignalBadge label="Possível duplicidade" tone="warning" />
                        ) : null}
                        <SignalBadge
                          label={formatPortalEnrichmentStatus(item.portalStatus)}
                          tone={resolvePortalStatusTone(item.portalStatus)}
                        />
                        <SignalBadge
                          label={formatProcessingStage(item.processingStage, item.portalStatus, item.analysisStatus)}
                          tone={resolveProcessingStageTone(item.processingStage, item.portalStatus, item.analysisStatus)}
                        />
                      </div>
                      <p className="mt-4 line-clamp-1 text-sm text-slate-300">{decisionReason}</p>
                      <div className="mt-5 grid gap-2">
                        <Button asChild className="h-10 w-full rounded-2xl bg-emerald-400 text-slate-950 hover:bg-emerald-300">
                          <Link
                            href={
                              pipelineState.status === "ANALYZED" && pipelineState.analysisId
                                ? (`/opportunities/${pipelineState.analysisId}/report` as Route)
                                : detailHref
                            }
                          >
                            {pipelineState.status === "ANALYZED" && pipelineState.analysisId
                              ? "Relatório completo"
                              : "Ver detalhes"}
                          </Link>
                        </Button>
                        <AnalysisActionButton
                          state={pipelineState}
                          isLoading={isStartingAnalysis}
                          onStart={() => handleImport(item)}
                          onReanalyze={() => handleImport(item, { reanalyze: true })}
                          className="border-white/15 text-slate-100 hover:bg-white/10"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          className="h-10 w-full gap-2 rounded-2xl border-white/15 text-slate-100 hover:bg-white/10"
                          disabled={isAddingToAgenda}
                          onClick={() => void handleAddToAgenda(item)}
                        >
                          {isAddingToAgenda ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CalendarPlus className="h-4 w-4" />
                          )}
                          Agenda
                        </Button>
                      </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {canPaginateResults ? (
            <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.06] px-4 py-4 shadow-[0_20px_50px_-38px_rgba(0,0,0,0.9)]">
              <RadarPaginationControls
                currentPage={response.page}
                totalPages={totalPages}
                isPending={isPending}
                onPageChange={handleChangeResultsPage}
                showPageNumbers
                className="justify-center sm:justify-between"
              />
            </div>
          ) : null}
        </section>
      </div>

      {false ? (
      <div className="grid items-start gap-4 lg:grid-cols-[270px_minmax(0,1fr)]">
        <Card className="surface-strong self-start">
          <CardContent className="space-y-3 pt-2">
            <div className="rounded-2xl border border-border/70 bg-secondary/25 p-3">
              <p className="panel-label">Radar essencial</p>
              <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">
                Comece pelo minimo necessario. Os filtros avancados ficam disponiveis apenas
                quando voce precisar refinar a busca.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {hasSavedPreferenceSignal ? (
                  <Button
                    type="button"
                    size="sm"
                    variant={filterMode === "preferencias" ? "default" : "outline"}
                    className="gap-2"
                    onClick={() => handleSelectMode("preferencias")}
                  >
                    <Sparkles className="h-4 w-4" />
                    Usar personalizacao
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="gap-2"
                  onClick={() => setShowAdvancedControls((current) => !current)}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  {showAdvancedControls ? "Ocultar avancado" : "Filtros avancados"}
                </Button>
              </div>
              {!showAdvancedControls && filterMode === "preferencias" ? (
                <div className="mt-3 rounded-xl border border-border/70 bg-white/85 px-3 py-2.5 text-sm dark:bg-[#111C31]/80">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    Busca personalizada ativa
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {preferences.keywords.trim() || "Sem palavras-chave definidas"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {preferences.ufs.length > 0
                      ? `UFs: ${preferences.ufs.join(", ")}`
                      : "Sem filtro de UF"}
                    {" • "}
                    {preferences.modalities.length > 0
                      ? `${preferences.modalities.length} modalidade(s)`
                      : "Sem filtro de modalidade"}
                  </p>
                </div>
              ) : null}
            </div>

            {showAdvancedControls ? (
              <div className="space-y-1">
                {filterMenu.map((item) => {
                  const Icon = item.icon;
                  const active = filterMode === item.key;

                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={cn(
                        "flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50",
                        active && "bg-secondary/60 font-semibold text-slate-900"
                      )}
                      onClick={() => handleSelectMode(item.key)}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <form className="space-y-2 border-t border-border/60 pt-3" onSubmit={handleSearchSubmit}>
              {!showAdvancedControls && filterMode !== "preferencias" && filterMode !== "favoritos" ? (
                <p className="text-xs text-muted-foreground">
                  Modo atual: {getFilterModeLabel(filterMode)}. Abra filtros avancados para trocar
                  cidade, modalidade, favoritos ou top 50.
                </p>
              ) : null}
            {filterMode !== "favoritos" && filterMode !== "preferencias" ? (
              <>
                <Label htmlFor="radar-query" className="text-xs">
                  Palavra-chave
                </Label>
                <Input
                  id="radar-query"
                  placeholder="Ex.: software, manutencao, material escolar"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </>
            ) : null}

            {filterMode === "estado" ? (
              <>
                <Label htmlFor="radar-uf-estado" className="text-xs">
                  Estado
                </Label>
                <select
                  id="radar-uf-estado"
                  className="h-12 w-full rounded-xl border border-input/90 bg-card px-4 text-sm text-slate-700 outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-ring/25 dark:bg-[#111C31] dark:text-slate-100 dark:[color-scheme:dark]"
                  value={uf}
                  onChange={(event) => setUf(event.target.value)}
                >
                  <option value="">Todos os estados</option>
                  {states.map((state) => (
                    <option key={state.uf} value={state.uf}>
                      {state.uf} - {state.name}
                    </option>
                  ))}
                </select>
              </>
            ) : null}

            {filterMode === "cidade" ? (
              <>
                <Label htmlFor="radar-uf-cidade" className="text-xs">
                  Estado
                </Label>
                <select
                  id="radar-uf-cidade"
                  className="h-12 w-full rounded-xl border border-input/90 bg-card px-4 text-sm text-slate-700 outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-ring/25 dark:bg-[#111C31] dark:text-slate-100 dark:[color-scheme:dark]"
                  value={uf}
                  onChange={(event) => {
                    setUf(event.target.value);
                    setCity("");
                  }}
                >
                  <option value="">Selecione o estado</option>
                  {states.map((state) => (
                    <option key={state.uf} value={state.uf}>
                      {state.uf} - {state.name}
                    </option>
                  ))}
                </select>

                <Label htmlFor="radar-city" className="text-xs">
                  Cidade
                </Label>
                <Input
                  id="radar-city"
                  placeholder={uf ? "Digite para filtrar cidades" : "Primeiro escolha o estado"}
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  onFocus={() => setShowCitySuggestions(true)}
                  onBlur={() => {
                    window.setTimeout(() => {
                      setShowCitySuggestions(false);
                    }, 120);
                  }}
                  disabled={!uf}
                />
                {showCitySuggestions && uf ? (
                  <div className="max-h-56 overflow-y-auto rounded-2xl border border-border/70 bg-white/95 p-1.5 shadow-soft dark:bg-[#111C31]/95">
                    {filteredCitySuggestions.length > 0 ? (
                      filteredCitySuggestions.map((cityName) => (
                        <button
                          key={cityName}
                          type="button"
                          className="w-full rounded-xl px-3 py-2 text-left text-sm text-slate-700 hover:bg-secondary/50 dark:text-slate-200"
                          onMouseDown={() => {
                            setCity(cityName);
                            setShowCitySuggestions(false);
                          }}
                        >
                          {cityName}
                        </button>
                      ))
                    ) : (
                      <p className="px-3 py-2 text-xs text-muted-foreground">
                        Nenhuma cidade encontrada para o texto digitado.
                      </p>
                    )}
                  </div>
                ) : null}
                {isLoadingCities ? (
                  <p className="text-xs text-muted-foreground">Carregando cidades...</p>
                ) : null}
              </>
            ) : null}

            {filterMode === "modalidade" ? (
              <>
                <Label htmlFor="radar-modalidade" className="text-xs">
                  Modalidade
                </Label>
                <select
                  id="radar-modalidade"
                  className="h-12 w-full rounded-xl border border-input/90 bg-card px-4 text-sm text-slate-700 outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-ring/25 dark:bg-[#111C31] dark:text-slate-100 dark:[color-scheme:dark]"
                  value={modality}
                  onChange={(event) => setModality(event.target.value)}
                >
                  <option value="">Todas as modalidades</option>
                  {radarModalityOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </>
            ) : null}

            {filterMode === "favoritos" ? (
              <p className="text-xs text-muted-foreground">
                Exibindo licitacoes que voce marcou como favoritas.
              </p>
            ) : null}

              {showAdvancedControls && filterMode === "preferencias" ? (
              <div className="space-y-2 rounded-xl border border-border/60 bg-secondary/25 p-2.5">
                <div className="space-y-2 rounded-xl border border-border/70 bg-white/80 p-2.5 dark:bg-[#111C31]/80">
                  <Label htmlFor="pref-cnpj" className="text-xs">
                    CNPJ da empresa (modo automatico por CNAE)
                  </Label>
                  <Input
                    id="pref-cnpj"
                    placeholder="00.000.000/0000-00"
                    value={magicCnpj}
                    onChange={(event) => setMagicCnpj(event.target.value)}
                  />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      disabled={isApplyingMagicPreferences}
                      onClick={() => applyMagicPreferences(false)}
                    >
                      {isApplyingMagicPreferences ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : null}
                      Gerar por CNAE
                    </Button>
                    <Button
                      type="button"
                      className="w-full"
                      disabled={isApplyingMagicPreferences}
                      onClick={() => applyMagicPreferences(true)}
                    >
                      {isApplyingMagicPreferences ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : null}
                      Aplicar e buscar
                    </Button>
                  </div>

                  {businessProfile ? (
                    <div className="rounded-lg border border-border/70 bg-secondary/20 px-2.5 py-2">
                      <p className="text-xs font-semibold text-slate-800">
                        {businessProfile?.tradeName ||
                          businessProfile?.companyName ||
                          "Empresa vinculada ao CNPJ"}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        CNAE principal:{" "}
                        {businessProfile?.primaryCnaeDescription || "Nao identificado"}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        CNAEs secundarios:{" "}
                        {(businessProfile?.secondaryCnaeDescriptions.length ?? 0) > 0
                          ? businessProfile?.secondaryCnaeDescriptions.slice(0, 3).join(", ")
                          : "Nao identificados"}
                      </p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        Keywords geradas: {businessProfile?.keywordHints.length ?? 0}
                        {businessProfile?.locationUf
                          ? ` · UF base ${businessProfile?.locationUf}`
                          : ""}
                      </p>
                      {businessProfile?.warning ? (
                        <p className="mt-1 text-[11px] text-amber-700">{businessProfile?.warning}</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <Label htmlFor="pref-keywords" className="text-xs">
                  Palavras-chave
                </Label>
                <Input
                  id="pref-keywords"
                  placeholder="Ex.: notebook, software, terceirizacao"
                  value={preferences.keywords}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      keywords: event.target.value
                    }))
                  }
                />

                <Label className="text-xs">UFs de interesse</Label>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-border/70 bg-white/80 p-2 dark:bg-[#111C31]/80">
                  <div className="grid grid-cols-3 gap-1.5">
                    {states.map((state) => {
                      const selected = preferences.ufs.includes(state.uf);
                      return (
                        <button
                          key={state.uf}
                          type="button"
                          className={cn(
                            "rounded-lg border px-2 py-1 text-xs transition",
                            selected
                              ? "border-primary/50 bg-primary/10 text-primary"
                              : "border-border/70 bg-white text-slate-700 hover:bg-secondary/40 dark:bg-[#0F172A] dark:text-slate-200"
                          )}
                          onClick={() => togglePreferenceUf(state.uf)}
                        >
                          {state.uf}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Label className="text-xs">Modalidades de interesse</Label>
                <div className="rounded-xl border border-border/70 bg-white/80 p-2 dark:bg-[#111C31]/80">
                  <div className="grid grid-cols-2 gap-1.5">
                    {radarModalityOptions.map((option) => {
                      const selected = preferences.modalities.includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          className={cn(
                            "rounded-lg border px-2 py-1 text-xs transition",
                            selected
                              ? "border-primary/50 bg-primary/10 text-primary"
                              : "border-border/70 bg-white text-slate-700 hover:bg-secondary/40 dark:bg-[#0F172A] dark:text-slate-200"
                          )}
                          onClick={() => togglePreferenceModality(option)}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Label htmlFor="pref-city" className="text-xs">
                  Cidade preferencial (opcional)
                </Label>
                <Input
                  id="pref-city"
                  placeholder="Ex.: Sao Paulo"
                  value={preferences.city}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      city: event.target.value
                    }))
                  }
                />

                <Label htmlFor="pref-days" className="text-xs">
                  Janela (dias)
                </Label>
                <Input
                  id="pref-days"
                  type="number"
                  min={1}
                  max={365}
                  value={String(preferences.daysBack)}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      daysBack: Number(event.target.value) || RADAR_DEFAULT_DAYS_BACK
                    }))
                  }
                />

                <div className="grid grid-cols-1 gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={isSavingPreferences}
                    onClick={savePreferences}
                  >
                    {isSavingPreferences ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : null}
                    Salvar preferencias do usuario
                  </Button>
                  <Button type="button" className="w-full" onClick={applyPreferencesSearch}>
                    Aplicar preferencias
                  </Button>
                </div>
              </div>
            ) : null}

              {filterMode !== "favoritos" ? (
              <Button type="submit" className="w-full gap-2" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                {filterMode === "preferencias" ? "Buscar conforme preferencias" : "Buscar"}
              </Button>
            ) : null}
            </form>

            {notice ? (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {notice}
            </div>
          ) : null}

            {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

            {importError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {importError}
            </div>
          ) : null}
          </CardContent>
        </Card>

      <Card className="surface-strong">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="min-w-0">
            <p className="panel-label">Resultado</p>
            <CardTitle className="mt-1 truncate text-2xl">Licitacoes</CardTitle>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <div className="inline-flex items-center rounded-full border border-border/70 bg-white p-1 dark:bg-[#111C31]">
              {visibleResultScopeTabs.map((tab) => {
                const active = resultScope === tab.key;

                return (
                  <button
                    key={tab.key}
                    type="button"
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium transition",
                      active
                        ? "bg-primary text-primary-foreground shadow-soft"
                        : "text-slate-700 hover:bg-secondary/50"
                    )}
                    onClick={() => setResultScope(tab.key)}
                  >
                    {tab.label}{" "}
                    <span className={cn("ml-1", active ? "text-primary-foreground/85" : "text-muted-foreground")}>
                      {tab.countLabel}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <p className="text-sm text-muted-foreground">
                {renderedCount} exibidos nesta página
                {visibleTotal !== renderedCount ? ` de ${visibleTotal} no total` : ""}
              </p>
              {canPaginateResults ? (
                <div className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-white p-1 dark:bg-[#111C31]">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-full px-2 text-xs"
                    disabled={response.page <= 1 || isPending}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    Anterior
                  </Button>
                  <span className="px-2 text-xs font-medium text-muted-foreground">
                    {response.page}/{totalPages}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 rounded-full px-2 text-xs"
                    disabled={response.page >= totalPages || isPending}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  >
                    Proxima
                  </Button>
                </div>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => handleChangeViewMode(viewMode === "grid" ? "list" : "grid")}
            >
              {viewMode === "grid" ? (
                <Rows3 className="h-4 w-4" />
              ) : (
                <LayoutGrid className="h-4 w-4" />
              )}
              {viewMode === "grid" ? "Lista" : "Cards"}
            </Button>
            <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-white px-3 py-1.5 dark:bg-[#111C31]">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <select
                aria-label="Ordenar licitacoes"
                className="bg-transparent text-sm text-slate-700 outline-none dark:text-slate-100 dark:[color-scheme:dark]"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as RadarSortOption)}
              >
                {visibleSortOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {isPending ? (
            <div className="workspace-note flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando na base oficial...
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {visibleQuickPresetTabs.map((tab) => {
              const active = quickPreset === tab.key;

              return (
                <button
                  key={tab.key}
                  type="button"
                  className={cn(
                    "inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-medium transition",
                    active
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border/70 bg-white text-slate-700 hover:bg-secondary/40 dark:bg-[#111C31] dark:text-slate-200"
                  )}
                  onClick={() => setQuickPreset(tab.key)}
                >
                  {tab.label}
                  <span className="ml-1 text-[11px] text-muted-foreground">{tab.count}</span>
                </button>
              );
            })}
          </div>

          {renderItems.length === 0 && !isPending ? (
            <EmptyState
              icon={Filter}
              title="Nenhuma licitacao encontrada"
              description={
                resultScope === "saved"
                  ? "Voce ainda nao marcou licitacoes favoritas."
                  : resultScope === "rejected"
                    ? "Nenhuma licitacao foi marcada como rejeitada."
                    : quickPreset !== "all"
                      ? "Nenhuma licitacao corresponde ao filtro rapido selecionado."
                    : filterMode === "favoritos"
                      ? "Voce ainda nao marcou licitacoes favoritas."
                      : "Ajuste filtros para ampliar a busca."
              }
            />
          ) : null}

          <div
            className={cn(
              "gap-3",
              viewMode === "grid"
                ? "grid sm:grid-cols-2 xl:grid-cols-3"
                : "flex flex-col"
            )}
          >
            {renderItems.map((item) => {
              const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
              const safeProcessUrl = normalizeSafeExternalUrl(item.processUrl);
              const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}` as Route;
              const riskSignal = computeOpportunityRiskSignal(item);
              const statusSignal = resolveOpportunityCardStatus(item, riskSignal.level);
              const decisionReason =
                item.decisionReasons?.[0]?.trim() ||
                item.historySignalReasons?.[0]?.trim() ||
                item.aiRelevanceJustification?.trim() ||
                item.profileFitReasons?.[0]?.trim() ||
                null;
              const editalReference = formatRadarEditalReference(item);
              const isCardGrid = viewMode === "grid";
              const isFavoriteItem = isFavorite(item.numeroControlePncp);
              const isRejectedItem = isRejected(item.numeroControlePncp);
              const isAddingToAgenda = Boolean(addingAgendaControls[item.numeroControlePncp]);
              const pipelineState =
                analysisPipelineState[item.numeroControlePncp] ??
                ({
                  status: item.analysisStatus ?? "NOT_ANALYZED",
                  analysisId: item.analysisId ?? null
                } satisfies AnalysisPipelineState);
              const isStartingAnalysis = Boolean(importingControls[item.numeroControlePncp]);

              if (!safePncpUrl) {
                return null;
              }

              return (
                <article
                  key={item.numeroControlePncp}
                  style={opportunityCardRenderStyle}
                  className={cn(
                    "rounded-[16px] border transition",
                    isCardGrid
                      ? "min-h-[238px] border-border/70 bg-white p-5 shadow-sm dark:bg-[#111C31]"
                      : "min-h-[190px] border-border/70 bg-white/90 p-5 dark:bg-[#111C31]/90"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className={cn(
                          "line-clamp-1 text-[11px] font-semibold uppercase tracking-[0.14em]",
                          "text-muted-foreground"
                        )}
                      >
                        {(item.modality ?? "Modalidade nao informada").toUpperCase()} • {editalReference}
                      </p>
                    </div>

                    <OpportunityCardMenu
                      detailHref={detailHref}
                      pncpUrl={safePncpUrl}
                      processUrl={safeProcessUrl}
                      isFavorite={isFavoriteItem}
                      isRejected={isRejectedItem}
                      onOpenDetail={() => cacheRadarDetailSnapshot(item)}
                      onAddToAgenda={() => void handleAddToAgenda(item)}
                      onToggleFavorite={() => toggleFavorite(item)}
                      onToggleRejected={() => toggleRejected(item)}
                      isAddingToAgenda={isAddingToAgenda}
                    />
                  </div>

                  <Link
                    href={detailHref}
                    className={cn(
                      "mt-4 block line-clamp-2 text-[18px] font-semibold leading-6 transition",
                      "text-slate-900 hover:text-primary dark:text-slate-100 dark:hover:text-primary"
                    )}
                    onClick={() => cacheRadarDetailSnapshot(item)}
                  >
                    {formatRadarCardObject(item)}
                  </Link>

                  <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[17px] font-bold text-emerald-700">
                      {formatCurrency(item.estimatedValue)}
                    </span>
                    <span className="text-sm font-medium text-slate-400">•</span>
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-slate-700">
                      <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                      {formatLocation(item.city, item.uf)}
                    </span>
                    {typeof item.distanceFromReferenceKm === "number" ? (
                      <span className="text-xs font-medium text-slate-500">
                        {formatDistanceKm(item.distanceFromReferenceKm)}
                      </span>
                    ) : null}
                  </div>

                  {item.normalizedItemCount > 0 ? (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
                      <p>{formatInteger(item.normalizedItemCount)} itens identificados</p>
                      <p className="mt-1">Valor estimado dos itens: {formatCurrency(item.normalizedItemsEstimatedTotalValue)}</p>
                      <p className="mt-1">Dados dos itens: {formatItemQuality(item.normalizedItemsQuality)}</p>
                    </div>
                  ) : null}

                  <div className="mt-4 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <Clock3 className="h-3.5 w-3.5 text-muted-foreground" />
                      {formatOpportunityDeadlineLabel(item)}
                    </span>
                    <SignalBadge label={statusSignal.label} tone={statusSignal.tone} />
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <SignalBadge label={formatOpportunitySource(item.source ?? "PNCP")} tone="neutral" />
                    <SignalBadge
                      label={formatOpportunityConfidence(item.confidence ?? "HIGH")}
                      tone={resolveConfidenceTone(item.confidence ?? "HIGH")}
                    />
                    <SignalBadge
                      label={formatEditalAvailability(item.editalAvailable !== false)}
                      tone={item.editalAvailable !== false ? "success" : "warning"}
                    />
                    {item.duplicateCandidate ? (
                      <SignalBadge label="Possível duplicidade" tone="warning" />
                    ) : null}
                    <SignalBadge
                      label={formatPortalEnrichmentStatus(item.portalStatus)}
                      tone={resolvePortalStatusTone(item.portalStatus)}
                    />
                    <SignalBadge
                      label={formatProcessingStage(item.processingStage, item.portalStatus, item.analysisStatus)}
                      tone={resolveProcessingStageTone(item.processingStage, item.portalStatus, item.analysisStatus)}
                    />
                  </div>

                  {decisionReason ? (
                    <p className="mt-3 line-clamp-2 text-xs leading-5 text-slate-600">{decisionReason}</p>
                  ) : null}

                  <div className="mt-5 grid gap-2 sm:grid-cols-3">
                    <Button asChild size="sm" className="h-9 w-full">
                      <Link
                        href={
                          pipelineState.status === "ANALYZED" && pipelineState.analysisId
                            ? (`/opportunities/${pipelineState.analysisId}/report` as Route)
                            : detailHref
                        }
                      >
                        {pipelineState.status === "ANALYZED" && pipelineState.analysisId
                          ? "Relatório completo"
                          : "Ver detalhes"}
                      </Link>
                    </Button>
                    <AnalysisActionButton
                      state={pipelineState}
                      isLoading={isStartingAnalysis}
                      onStart={() => handleImport(item)}
                      onReanalyze={() => handleImport(item, { reanalyze: true })}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-9 w-full gap-2"
                      disabled={isAddingToAgenda}
                      onClick={() => void handleAddToAgenda(item)}
                    >
                      {isAddingToAgenda ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CalendarPlus className="h-4 w-4" />
                      )}
                      Agenda
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          {canPaginateResults ? (
            <div className="space-y-2 border-t border-border/70 pt-3">
              <p className="text-sm text-muted-foreground">
                Pagina {response.page} de {totalPages}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={response.page <= 1 || isPending}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={response.page >= totalPages || isPending}
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                >
                  Proxima
                </Button>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {availablePages.map((pageNumber) => (
                  <Button
                    key={pageNumber}
                    variant={response.page === pageNumber ? "default" : "outline"}
                    size="sm"
                    className="min-w-10"
                    disabled={isPending}
                    onClick={() => setPage(pageNumber)}
                  >
                    {pageNumber}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
      </div>
      ) : null}

      {importExperience && !showCnpjOnboarding ? (
        <AnalysisProgressModal
          open
          title={
            importExperience.stage === "error"
              ? "Falha ao enviar esta licitacao"
              : importExperience.stage === "success"
                ? "Edital enviado"
                : "Enviando edital para analise"
          }
          subtitle={importExperience.title}
          steps={importExperienceSteps.map((step) => step.label)}
          activeStep={resolveImportExperienceStepIndex(importExperience.stage)}
          status={
            importExperience.stage === "error"
              ? "error"
              : importExperience.stage === "success"
                ? "success"
                : "running"
          }
          progressPercent={resolveImportExperienceProgress(importExperience.stage)}
          errorMessage={importError ?? "Nao foi possivel concluir a analise agora. Tente novamente."}
          successMessage="Edital enviado para análise"
          zIndexClassName="z-[79]"
        />
      ) : null}

      {toastMessage ? (
        <div className="fixed bottom-5 right-5 z-[90] max-w-sm rounded-lg border border-emerald-200 bg-white px-4 py-3 text-sm font-medium text-slate-900 shadow-xl">
          {toastMessage}
        </div>
      ) : null}

      {showCnpjOnboarding ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl dark:border-[#1E2A44] dark:bg-[#0F172A]">
            <div className="bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#0EA5E9] px-5 py-4 text-white">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/80">
                <Sparkles className="h-3.5 w-3.5" />
                Licitacoes inteligentes
              </div>
              <h3 className="mt-2 text-2xl font-semibold">
                Configure seu CNPJ uma unica vez
              </h3>
              <p className="mt-1.5 text-sm leading-6 text-white/90">
                Vamos buscar sua empresa, CNAEs e gerar palavras-chave automaticamente.
                Depois disso, o Radar prioriza licitacoes alinhadas ao seu perfil.
              </p>
            </div>

            <div className="space-y-4 p-5">
              <div className="space-y-2">
                <Label htmlFor="onboarding-cnpj" className="text-xs">
                  CNPJ
                </Label>
                <Input
                  id="onboarding-cnpj"
                  placeholder="00.000.000/0000-00"
                  value={magicCnpj}
                  onChange={(event) => setMagicCnpj(event.target.value)}
                  disabled={isApplyingMagicPreferences}
                />
              </div>

              {(isApplyingMagicPreferences || onboardingCompleted) ? (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B]">
                      Processando com IA
                    </p>
                    <p className="text-xs font-semibold text-[#2563EB]">
                      {onboardingProgressPercent}%
                    </p>
                  </div>

                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#22C55E] via-[#2563EB] to-[#0EA5E9] transition-all duration-500"
                      style={{ width: `${onboardingProgressPercent}%` }}
                    />
                  </div>

                  <div className="mt-3 space-y-1.5">
                    {onboardingSteps.map((stepLabel, index) => {
                      const stepNumber = index + 1;
                      const isDone = cnpjProgressStep > stepNumber || onboardingCompleted;
                      const isCurrent = cnpjProgressStep === stepNumber && !onboardingCompleted;

                      return (
                        <p
                          key={stepLabel}
                          className={cn(
                            "flex items-center gap-2 text-sm transition",
                            isDone ? "text-emerald-700" : isCurrent ? "text-primary" : "text-[#64748B]"
                          )}
                        >
                          {isDone ? (
                            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-100">
                              <CheckCircle2 className="h-3 w-3" />
                            </span>
                          ) : isCurrent ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#CBD5E1] text-[10px]">
                              {stepNumber}
                            </span>
                          )}
                          {stepLabel}
                        </p>
                      );
                    })}
                  </div>

                  {onboardingCompleted ? (
                    <div className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-2 text-sm text-emerald-700">
                      Preferencias inteligentes salvas. Carregando licitacoes do seu perfil...
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-sm text-[#475467]">
                  Digite seu CNPJ e clique em <span className="font-semibold">Salvar e continuar</span>.
                </div>
              )}

            {onboardingError ? (
              <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {onboardingError}
              </div>
            ) : null}

            <div className="mt-1 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setShowCnpjOnboarding(false);
                  setOnboardingError(null);
                  setCnpjProgressStep(0);
                }}
                disabled={isApplyingMagicPreferences || onboardingCompleted}
              >
                Agora nao
              </Button>
              <Button
                type="button"
                className="gap-2"
                onClick={() =>
                  applyMagicPreferences(true, {
                    silent: true,
                    keepCurrentMode: true,
                    onSuccess: () => {
                      setCnpjProgressStep(onboardingSteps.length + 1);
                      window.setTimeout(() => {
                        setShowCnpjOnboarding(false);
                        setOnboardingError(null);
                        setCnpjProgressStep(0);
                      }, 900);
                    }
                  })
                }
                disabled={isApplyingMagicPreferences || onboardingCompleted}
              >
                {isApplyingMagicPreferences ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                Salvar e continuar
              </Button>
            </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function summarizeRadarAiFeedback(ai: RadarSearchResponse["ai"]) {
  if (!ai) {
    return {
      summary: null,
      signals: []
    };
  }

  const summaryParts: string[] = [];
  const signals: string[] = [];

  if (ai.interpretation) {
    const filters: string[] = [];

    if (ai.interpretation.uf) {
      filters.push(`UF ${ai.interpretation.uf}`);
    }

    if (ai.interpretation.city) {
      filters.push(`cidade ${ai.interpretation.city}`);
    }

    if (ai.interpretation.modality) {
      filters.push(`modalidade ${ai.interpretation.modality}`);
    }

    if (ai.interpretation.queryTerms) {
      filters.push(`termos "${ai.interpretation.queryTerms}"`);
    }

    if (filters.length > 0) {
      const sourceLabel =
        ai.interpretation.source === "ai"
          ? "Busca interpretada por IA"
          : "Busca interpretada por regras";
      summaryParts.push(`${sourceLabel}: ${filters.join(", ")}.`);
    }

    if (typeof ai.interpretation.confidence === "number") {
      const confidencePercent = Math.round(Math.max(0, Math.min(1, ai.interpretation.confidence)) * 100);
      signals.push(`Confianca da interpretacao: ${confidencePercent}%.`);
    }

    if (ai.interpretation.rationale) {
      signals.push(ai.interpretation.rationale);
    }
  }

  if (ai.rerank) {
    const sourceLabel =
      ai.rerank.source === "ai"
        ? "Resultados reordenados por relevancia com IA."
        : "Resultados reordenados por relevancia (motor local).";
    summaryParts.push(sourceLabel);

    if (typeof ai.rerank.coverage === "number") {
      const coveragePercent = Math.round(Math.max(0, Math.min(1, ai.rerank.coverage)) * 100);
      signals.push(`Cobertura do rerank: ${coveragePercent}% dos itens.`);
    }

    for (const signal of ai.rerank.topSignals.slice(0, 3)) {
      if (signal.trim().length > 0) {
        signals.push(signal.trim());
      }
    }
  }

  if (ai.orchestration) {
    const strategyLabel =
      ai.orchestration.strategy === "hybrid-ai-fit"
        ? "Orquestracao hibrida (IA + perfil)"
        : ai.orchestration.strategy === "rerank-focused"
          ? "Orquestracao com foco em relevancia"
          : ai.orchestration.strategy === "fit-personalized"
            ? "Orquestracao por fit do perfil"
            : "Orquestracao basica";
    summaryParts.push(`${strategyLabel}.`);

    if (typeof ai.orchestration.averageConfidence === "number") {
      const avgPercent = Math.round(Math.max(0, Math.min(1, ai.orchestration.averageConfidence)) * 100);
      signals.push(`Confianca media das recomendacoes: ${avgPercent}%.`);
    }

    signals.push(
      `Acoes sugeridas: priorizar ${ai.orchestration.actionDistribution.PRIORIZAR}, analisar ${ai.orchestration.actionDistribution.ANALISAR}, monitorar ${ai.orchestration.actionDistribution.MONITORAR}.`
    );

    if (ai.orchestration.decisionModel) {
      signals.push(`Modelo de decisao: ${ai.orchestration.decisionModel}.`);
    }

    if (ai.orchestration.historyEnabled) {
      const sample = typeof ai.orchestration.historySampleSize === "number"
        ? ai.orchestration.historySampleSize
        : null;
      signals.push(
        sample != null
          ? `Historico do cliente aplicado (${sample} eventos analisados).`
          : "Historico do cliente aplicado na decisao."
      );
    }

    if (ai.orchestration.layerAverages) {
      const layer = ai.orchestration.layerAverages;
      signals.push(
        `Camadas medias: fit ${Math.round(layer.fit * 100)}%, IA ${Math.round(layer.ai * 100)}%, historico ${Math.round(layer.history * 100)}%.`
      );
    }
  }

  return {
    summary: summaryParts.length > 0 ? summaryParts.join(" ") : null,
    signals
  };
}

function shouldPreserveApiRelevanceOrder(ai: RadarSearchResponse["ai"]) {
  if (!ai) {
    return false;
  }

  if (ai.rerank) {
    return true;
  }

  return (
    ai.orchestration?.strategy === "fit-personalized" ||
    ai.orchestration?.strategy === "hybrid-ai-fit"
  );
}

function sortRadarItems(
  items: RadarOpportunity[],
  sortBy: RadarSortOption,
  keepApiOrderForRelevance = false
) {
  const sorted = [...items];

  if (sortBy === "relevance" && keepApiOrderForRelevance) {
    return sorted;
  }

  sorted.sort((left, right) => {
    if (sortBy === "relevance") {
      const leftReference = getReferenceTimestamp(left);
      const rightReference = getReferenceTimestamp(right);
      return rightReference - leftReference;
    }

    const leftReference = getReferenceTimestamp(left);
    const rightReference = getReferenceTimestamp(right);

    if (sortBy === "recent") {
      return rightReference - leftReference;
    }

    if (sortBy === "oldest") {
      return leftReference - rightReference;
    }

    if (sortBy === "profile_fit") {
      const byFit = compareNullableNumbersDesc(
        left.profileFitScore ?? null,
        right.profileFitScore ?? null
      );
      if (byFit !== 0) {
        return byFit;
      }

      const byDistance = compareNullableNumbersAsc(
        left.distanceFromReferenceKm ?? null,
        right.distanceFromReferenceKm ?? null
      );
      if (byDistance !== 0) {
        return byDistance;
      }

      return rightReference - leftReference;
    }

    if (sortBy === "decision_confidence") {
      const byConfidence = compareNullableNumbersDesc(
        left.decisionConfidence ?? null,
        right.decisionConfidence ?? null
      );
      if (byConfidence !== 0) {
        return byConfidence;
      }

      const byActionRank =
        rankDecisionAction(right.decisionAction ?? null) - rankDecisionAction(left.decisionAction ?? null);
      if (byActionRank !== 0) {
        return byActionRank;
      }

      const byFit = compareNullableNumbersDesc(
        left.profileFitScore ?? null,
        right.profileFitScore ?? null
      );
      if (byFit !== 0) {
        return byFit;
      }

      return rightReference - leftReference;
    }

    if (sortBy === "nearest") {
      return compareNullableNumbersAsc(
        left.distanceFromReferenceKm ?? null,
        right.distanceFromReferenceKm ?? null
      );
    }

    if (sortBy === "opening_soon") {
      const leftOpening = getOptionalTimestamp(left.openingAt);
      const rightOpening = getOptionalTimestamp(right.openingAt);
      return compareUpcomingOpeningsAsc(leftOpening, rightOpening, Date.now());
    }

    if (sortBy === "opening_late") {
      const leftOpening = getOptionalTimestamp(left.openingAt);
      const rightOpening = getOptionalTimestamp(right.openingAt);
      return compareNullableNumbersDesc(leftOpening, rightOpening);
    }

    if (sortBy === "highest_value") {
      return compareNullableNumbersDesc(left.estimatedValue, right.estimatedValue);
    }

    if (sortBy === "lowest_value") {
      return compareNullableNumbersAsc(left.estimatedValue, right.estimatedValue);
    }

    const byAgency = left.agency.localeCompare(right.agency, "pt-BR");
    if (byAgency !== 0) {
      return byAgency;
    }

    return rightReference - leftReference;
  });

  return sorted;
}

function rankDecisionAction(value: RadarOpportunity["decisionAction"]) {
  if (value === "PRIORIZAR") {
    return 3;
  }

  if (value === "ANALISAR") {
    return 2;
  }

  if (value === "MONITORAR") {
    return 1;
  }

  return 0;
}

function rotateRadarItems(items: RadarOpportunity[], offsetSeed: number) {
  if (items.length <= 1) {
    return items;
  }

  const offset = Math.abs(Math.trunc(offsetSeed)) % items.length;
  if (offset === 0) {
    return items;
  }

  return [...items.slice(offset), ...items.slice(0, offset)];
}

function getReferenceTimestamp(item: RadarOpportunity) {
  return (
    getOptionalTimestamp(item.publishedAt) ??
    getOptionalTimestamp(item.openingAt) ??
    Number.MIN_SAFE_INTEGER
  );
}

function getOptionalTimestamp(value: string | null) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function compareNullableNumbersAsc(left: number | null, right: number | null) {
  if (left == null && right == null) {
    return 0;
  }

  if (left == null) {
    return 1;
  }

  if (right == null) {
    return -1;
  }

  return left - right;
}

function compareUpcomingOpeningsAsc(
  left: number | null,
  right: number | null,
  referenceTimestamp: number
) {
  const leftBucket = classifyOpeningBucket(left, referenceTimestamp);
  const rightBucket = classifyOpeningBucket(right, referenceTimestamp);

  if (leftBucket !== rightBucket) {
    return leftBucket - rightBucket;
  }

  if (leftBucket === 0 && left != null && right != null) {
    return left - right;
  }

  if (leftBucket === 1 && left != null && right != null) {
    return right - left;
  }

  return 0;
}

function classifyOpeningBucket(value: number | null, referenceTimestamp: number) {
  if (value == null) {
    return 2;
  }

  if (value >= referenceTimestamp) {
    return 0;
  }

  return 1;
}

function compareNullableNumbersDesc(left: number | null, right: number | null) {
  if (left == null && right == null) {
    return 0;
  }

  if (left == null) {
    return 1;
  }

  if (right == null) {
    return -1;
  }

  return right - left;
}

type OpportunityRiskLevel = "BAIXO" | "MEDIO" | "ALTO";

function computeOpportunityRiskSignal(item: RadarOpportunity): {
  level: OpportunityRiskLevel;
  reason: string;
} {
  const now = Date.now();
  const openingTimestamp = getOptionalTimestamp(item.openingAt);
  const closingTimestamp = getOptionalTimestamp(item.closingAt);
  const activeWindowTimestamp = closingTimestamp ?? openingTimestamp;

  if (activeWindowTimestamp == null) {
    return {
      level: "MEDIO",
      reason: "Prazo sem data consolidada"
    };
  }

  const diffInDays = (activeWindowTimestamp - now) / (1000 * 60 * 60 * 24);

  if (diffInDays < 0) {
    return {
      level: "ALTO",
      reason: "Janela possivelmente encerrada"
    };
  }

  if (diffInDays <= 2) {
    return {
      level: "ALTO",
      reason: "Janela critica (ate 2 dias)"
    };
  }

  if (diffInDays <= 7) {
    return {
      level: "MEDIO",
      reason: "Janela curta (ate 7 dias)"
    };
  }

  return {
    level: "BAIXO",
    reason: "Janela operacional saudavel"
  };
}

function matchQuickPreset(item: RadarOpportunity, preset: RadarQuickPreset) {
  if (preset === "all") {
    return true;
  }

  if (preset === "prioritize_ai") {
    return resolveOpportunityCardStatus(item, computeOpportunityRiskSignal(item).level).label === "Boa oportunidade";
  }

  if (preset === "analyze_ai") {
    return resolveOpportunityCardStatus(item, computeOpportunityRiskSignal(item).level).label === "Vale analisar";
  }

  if (preset === "risk_ai") {
    return resolveOpportunityCardStatus(item, computeOpportunityRiskSignal(item).level).label === "Risco alto";
  }

  if (preset === "high_confidence_ai") {
    return (
      typeof item.decisionConfidence === "number" &&
      Number.isFinite(item.decisionConfidence) &&
      item.decisionConfidence >= 0.75
    );
  }

  if (preset === "high_value") {
    return typeof item.estimatedValue === "number" && item.estimatedValue >= 500_000;
  }

  if (preset === "without_value") {
    return item.estimatedValue == null || item.estimatedValue <= 0;
  }

  const now = Date.now();
  const openingTimestamp = getOptionalTimestamp(item.openingAt);
  const closingTimestamp = getOptionalTimestamp(item.closingAt);
  const activeWindowTimestamp = closingTimestamp ?? openingTimestamp;

  if (activeWindowTimestamp == null) {
    return false;
  }

  const diffMs = activeWindowTimestamp - now;

  if (preset === "open") {
    return diffMs >= 0;
  }

  if (preset === "critical") {
    return diffMs >= 0 && diffMs <= 1000 * 60 * 60 * 48;
  }

  return true;
}

function resolveOpportunityCardStatus(
  item: RadarOpportunity,
  riskLevel: OpportunityRiskLevel
): {
  label: "Boa oportunidade" | "Vale analisar" | "Risco alto";
  tone: "success" | "warning" | "danger";
} {
  if (riskLevel === "ALTO") {
    return {
      label: "Risco alto",
      tone: "danger"
    };
  }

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
    return {
      label: "Boa oportunidade",
      tone: "success"
    };
  }

  return {
    label: "Vale analisar",
    tone: "warning"
  };
}

function defaultOpportunityInsight(
  item: RadarOpportunity,
  status: "Boa oportunidade" | "Vale analisar" | "Risco alto"
) {
  if (status === "Risco alto") {
    return "Prazo ou condição merece atenção antes de avançar";
  }

  if (/registro de pre[cç]o/i.test(`${item.objectSummary} ${item.caseName}`)) {
    return "Registro de preço pode aumentar concorrência";
  }

  if (/crea|respons[aá]vel t[eé]cnico|qualifica[cç][aã]o t[eé]cnica/i.test(`${item.objectSummary} ${item.caseName}`)) {
    return "Exigência técnica merece revisão";
  }

  return "Objeto pode estar alinhado com sua atuação";
}

function getFilterModeLabel(mode: FilterMode) {
  if (mode === "estado") {
    return "Por estado";
  }

  if (mode === "cidade") {
    return "Por cidade";
  }

  if (mode === "modalidade") {
    return "Por modalidade";
  }

  if (mode === "top50") {
    return "Top 50";
  }

  if (mode === "favoritos") {
    return "Favoritos";
  }

  return "Minhas preferencias";
}

function SignalBadge({
  label,
  tone,
  icon: Icon
}: {
  label: string;
  tone: "neutral" | "success" | "warning" | "danger";
  icon?: LucideIcon;
}) {
  const toneClass =
    tone === "success"
      ? "border-emerald-300/70 bg-emerald-50 text-emerald-700"
      : tone === "warning"
        ? "border-amber-300/70 bg-amber-50 text-amber-700"
        : tone === "danger"
          ? "border-rose-300/70 bg-rose-50 text-rose-700"
          : "border-border/70 bg-white text-slate-700 dark:bg-[#111C31] dark:text-slate-200";

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs",
        toneClass
      )}
    >
      {Icon ? <Icon className="h-3 w-3 shrink-0" /> : null}
      <span className="truncate">{label}</span>
    </span>
  );
}

function formatOpportunitySource(source: OpportunitySource) {
  const labels: Record<OpportunitySource, string> = {
    PNCP: "PNCP",
    DOU: "DOU",
    DOE_SP: "DOE SP",
    DOE_MG: "DOE MG",
    LICITANET: "Licitanet",
    PORTAL: "Portal"
  };

  return labels[source] ?? "Fonte";
}

function formatOpportunityConfidence(confidence: OpportunityConfidence) {
  const labels: Record<OpportunityConfidence, string> = {
    HIGH: "Alta confiança",
    MEDIUM: "Média confiança",
    LOW: "Baixa confiança"
  };

  return labels[confidence] ?? "Confiança";
}

function resolveConfidenceTone(confidence: OpportunityConfidence): "success" | "warning" | "danger" {
  if (confidence === "LOW") {
    return "danger";
  }

  if (confidence === "MEDIUM") {
    return "warning";
  }

  return "success";
}

function formatEditalAvailability(value: boolean) {
  return value ? "Edital disponível" : "Edital não encontrado";
}

function formatPortalEnrichmentStatus(status: PortalEnrichmentStatus | null | undefined) {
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

function resolvePortalStatusTone(status: PortalEnrichmentStatus | null | undefined): "neutral" | "success" | "warning" | "danger" {
  if (status === "ENRICHED") return "success";
  if (status === "PENDING" || status === "CANDIDATE" || status === "DISABLED") return "warning";
  if (status === "FAILED") return "danger";
  return "neutral";
}

function AnalysisActionButton({
  state,
  isLoading,
  onStart,
  onReanalyze,
  className
}: {
  state: AnalysisPipelineState;
  isLoading: boolean;
  onStart: () => void;
  onReanalyze: () => void;
  className?: string;
}) {
  if (isLoading || state.status === "PROCESSING") {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled
        className={cn("h-9 w-full gap-2", className)}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        Em análise...
      </Button>
    );
  }

  if (state.status === "ANALYZED") {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn("h-9 w-full gap-2", className)}
        onClick={onReanalyze}
      >
        <Sparkles className="h-3.5 w-3.5" />
        Reanalisar
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn("h-9 w-full gap-2", className)}
      onClick={onStart}
    >
      <Sparkles className="h-3.5 w-3.5" />
      Analisar edital
    </Button>
  );
}

function DashboardMetric({
  label,
  value,
  tone = "neutral",
  icon: Icon
}: {
  label: string;
  value: string;
  tone?: "neutral" | "success" | "warning" | "danger";
  icon: LucideIcon;
}) {
  const toneClass =
    tone === "success"
      ? {
          card: "border-emerald-300/20 bg-emerald-300/10",
          value: "text-emerald-300",
          icon: "bg-emerald-300/15 text-emerald-200"
        }
      : tone === "warning"
        ? {
            card: "border-amber-300/20 bg-amber-300/10",
            value: "text-amber-300",
            icon: "bg-amber-300/15 text-amber-200"
          }
        : tone === "danger"
          ? {
              card: "border-rose-300/20 bg-rose-300/10",
              value: "text-rose-300",
              icon: "bg-rose-300/15 text-rose-200"
            }
          : {
              card: "border-white/10 bg-white/[0.06]",
              value: "text-white",
              icon: "bg-white/10 text-slate-200"
            };

  return (
    <div className={cn("rounded-3xl border p-4 shadow-[0_20px_50px_-38px_rgba(0,0,0,0.9)]", toneClass.card)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={cn("text-4xl font-bold tracking-tight", toneClass.value)}>{value}</p>
          <p className="mt-1 text-sm text-slate-300">{label}</p>
        </div>
        <div className={cn("flex h-10 w-10 items-center justify-center rounded-2xl", toneClass.icon)}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

function DashboardMetricSkeleton() {
  return (
    <div className="h-[104px] animate-pulse rounded-3xl border border-white/10 bg-white/[0.06]" />
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="min-w-36 flex-1 text-xs font-medium text-slate-400">
      {label}
      <select
        className="mt-1 h-10 w-full rounded-2xl border border-white/10 bg-slate-950/40 px-3 text-sm text-white outline-none transition focus:border-emerald-300/50 dark:[color-scheme:dark]"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={`${label}-${option.value}`} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function getVisiblePaginationPages(totalPages: number, currentPage: number) {
  const pages = new Set([1, totalPages]);

  for (let pageNumber = currentPage - 2; pageNumber <= currentPage + 2; pageNumber += 1) {
    if (pageNumber >= 1 && pageNumber <= totalPages) {
      pages.add(pageNumber);
    }
  }

  return Array.from(pages).sort((left, right) => left - right);
}

function RadarPaginationControls({
  currentPage,
  totalPages,
  isPending,
  onPageChange,
  showPageNumbers = false,
  className
}: {
  currentPage: number;
  totalPages: number;
  isPending: boolean;
  onPageChange: (page: number) => void;
  showPageNumbers?: boolean;
  className?: string;
}) {
  const pageNumbers = showPageNumbers ? getVisiblePaginationPages(totalPages, currentPage) : [];

  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-2", className)}>
      <div className="inline-flex items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.06] p-1 text-slate-200">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 rounded-xl px-3 text-xs text-slate-200 hover:bg-white/10 hover:text-white"
          disabled={currentPage <= 1 || isPending}
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        >
          Anterior
        </Button>
        <span className="px-2 text-xs font-semibold text-slate-300">
          Página {currentPage} de {totalPages}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 rounded-xl px-3 text-xs text-slate-200 hover:bg-white/10 hover:text-white"
          disabled={currentPage >= totalPages || isPending}
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
        >
          Próxima
        </Button>
      </div>

      {showPageNumbers ? (
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/25 p-1">
          {pageNumbers.map((pageNumber) => (
            <Button
              key={pageNumber}
              type="button"
              variant={currentPage === pageNumber ? "default" : "ghost"}
              size="sm"
              className={cn(
                "h-8 min-w-8 rounded-xl px-2 text-xs",
                currentPage === pageNumber
                  ? "bg-emerald-300 text-slate-950 hover:bg-emerald-200"
                  : "text-slate-300 hover:bg-white/10 hover:text-white"
              )}
              disabled={isPending}
              onClick={() => onPageChange(pageNumber)}
            >
              {pageNumber}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function OpportunityCardMenu({
  detailHref,
  pncpUrl,
  processUrl,
  isFavorite,
  isRejected,
  isAddingToAgenda,
  onOpenDetail,
  onAddToAgenda,
  onToggleFavorite,
  onToggleRejected
}: {
  detailHref: Route;
  pncpUrl: string;
  processUrl: string | null;
  isFavorite: boolean;
  isRejected: boolean;
  isAddingToAgenda: boolean;
  onOpenDetail: () => void;
  onAddToAgenda: () => void;
  onToggleFavorite: () => void;
  onToggleRejected: () => void;
}) {
  return (
    <details className="group relative shrink-0">
      <summary
        className="inline-flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full border border-border/70 bg-white text-slate-500 transition hover:bg-secondary/40 dark:bg-[#111C31] dark:text-slate-300"
        aria-label="Mais ações"
      >
        <MoreHorizontal className="h-4 w-4" />
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-44 overflow-hidden rounded-xl border border-border/70 bg-white p-1.5 shadow-lg dark:bg-[#111C31]">
        <MenuLink href={detailHref} onClick={onOpenDetail}>Detalhes</MenuLink>
        <MenuExternalLink href={pncpUrl}>Portal</MenuExternalLink>
        {processUrl ? <MenuExternalLink href={processUrl}>Processo</MenuExternalLink> : null}
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-200"
          onClick={(event) => {
            event.preventDefault();
            onAddToAgenda();
            event.currentTarget.closest("details")?.removeAttribute("open");
          }}
          disabled={isAddingToAgenda}
        >
          {isAddingToAgenda ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <CalendarPlus className="h-3.5 w-3.5" />
          )}
          Agenda
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-200"
          onClick={(event) => {
            event.preventDefault();
            onToggleFavorite();
            event.currentTarget.closest("details")?.removeAttribute("open");
          }}
          disabled={isRejected}
        >
          <Star className={cn("h-3.5 w-3.5", isFavorite && "fill-amber-500 text-amber-600")} />
          {isFavorite ? "Remover favorito" : "Favoritar"}
        </button>
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50 dark:text-slate-200"
          onClick={(event) => {
            event.preventDefault();
            onToggleRejected();
            event.currentTarget.closest("details")?.removeAttribute("open");
          }}
        >
          <X className="h-3.5 w-3.5" />
          {isRejected ? "Remover rejeição" : "Descartar"}
        </button>
      </div>
    </details>
  );
}

function MenuLink({
  href,
  children,
  onClick
}: {
  href: Route;
  children: React.ReactNode;
  onClick?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-700 transition hover:bg-secondary/50 dark:text-slate-200"
    >
      {children}
    </Link>
  );
}

function MenuExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-700 transition hover:bg-secondary/50 dark:text-slate-200"
    >
      {children}
      <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
    </a>
  );
}

function formatCurrency(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "Sem valor";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatInteger(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "0";
  }

  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 0
  }).format(value);
}

function formatItemQuality(quality: OpportunityItemDataQuality | null | undefined) {
  if (quality === "HIGH") return "Alta";
  if (quality === "MEDIUM") return "Média";
  if (quality === "LOW") return "Baixa";
  return "Não informado";
}

function formatProcessingStage(
  stage: OpportunityProcessingStage | null | undefined,
  portalStatus?: PortalEnrichmentStatus | null,
  analysisStatus?: AnalysisPipelineStatus | null
) {
  if (analysisStatus === "ANALYZED" || stage === "ANALYZED") return "Análise disponível";
  if (stage === "ENRICHING" || portalStatus === "PENDING") return "Carregando dados do portal...";
  if (stage === "ENRICHED" || portalStatus === "ENRICHED" || portalStatus === "CANDIDATE") return "Dados enriquecidos";
  return "Dados básicos";
}

function resolveProcessingStageTone(
  stage: OpportunityProcessingStage | null | undefined,
  portalStatus?: PortalEnrichmentStatus | null,
  analysisStatus?: AnalysisPipelineStatus | null
): "neutral" | "success" | "warning" | "danger" {
  if (analysisStatus === "ANALYZED" || stage === "ANALYZED" || stage === "ENRICHED" || portalStatus === "ENRICHED") {
    return "success";
  }
  if (stage === "ENRICHING" || portalStatus === "PENDING" || portalStatus === "CANDIDATE") {
    return "warning";
  }
  if (portalStatus === "FAILED") {
    return "danger";
  }
  return "neutral";
}

function formatDistanceKm(value: number) {
  if (!Number.isFinite(value) || value < 0) {
    return "";
  }

  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: value < 10 ? 1 : 0,
    maximumFractionDigits: value < 10 ? 1 : 0
  })} km`;
}

function formatCompactDate(value: string | null) {
  if (!value) {
    return "Sem data";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Sem data";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

function formatOpportunityDateLabel(item: RadarOpportunity) {
  if (item.closingAt) {
    return `Prazo ${formatCompactDate(item.closingAt)}`;
  }

  if (item.openingAt) {
    return `Inicio ${formatCompactDate(item.openingAt)}`;
  }

  if (item.publishedAt) {
    return `Publicacao ${formatCompactDate(item.publishedAt)}`;
  }

  return "Data nao informada";
}

function formatOpportunityDeadlineLabel(item: RadarOpportunity) {
  if (item.closingAt) {
    return `Até ${formatCompactDate(item.closingAt)}`;
  }

  if (item.openingAt) {
    return `Até ${formatCompactDate(item.openingAt)}`;
  }

  if (item.publishedAt) {
    return `Publicado em ${formatCompactDate(item.publishedAt)}`;
  }

  return "Prazo não informado";
}

function formatLocation(city: string | null, uf: string | null) {
  if (city && uf) {
    return `${city}/${uf}`;
  }

  if (city) {
    return city;
  }

  if (uf) {
    return uf;
  }

  return "Sem local";
}

function resolveImportExperienceStepIndex(stage: ImportExperienceStage) {
  if (stage === "error") {
    return importExperienceSteps.length - 1;
  }

  if (stage === "success") {
    return importExperienceSteps.length;
  }

  const index = importExperienceSteps.findIndex((step) => step.stage === stage);
  return index < 0 ? 0 : index;
}

function resolveImportExperienceProgress(stage: ImportExperienceStage) {
  if (stage === "error" || stage === "success") {
    return 100;
  }

  const index = resolveImportExperienceStepIndex(stage);
  const progressByIndex = [72];
  return progressByIndex[index] ?? 18;
}

function formatStartAnalysisError(payload: { error?: string; details?: unknown } | null) {
  const message = payload?.error?.trim() || "Falha ao enviar edital para analise.";
  const detail =
    typeof payload?.details === "string" && payload.details.trim()
      ? payload.details.trim()
      : null;

  if (!detail || detail === message) {
    return message;
  }

  return `${message} ${detail}`;
}

function pause(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function normalizeRadarPreferences(input?: Partial<RadarPreferences> | null): RadarPreferences {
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
        : RADAR_DEFAULT_DAYS_BACK
  };
}

function dedupeRadarOpportunities(items: RadarOpportunity[]) {
  const seen = new Set<string>();
  const deduped: RadarOpportunity[] = [];

  for (const item of items) {
    const key = item.numeroControlePncp.trim();

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    deduped.push(item);
  }

  return deduped;
}

function normalizeCityText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function formatRadarCardObject(item: {
  objectSummary: string;
  caseName: string;
}) {
  const source = (item.objectSummary || item.caseName || "Objeto nao informado no retorno publico.").trim();
  if (source.length <= 150) {
    return source;
  }

  return `${source.slice(0, 149).trimEnd()}...`;
}

function formatRadarEditalReference(item: {
  procurementNumber: string | null;
  numeroControlePncp: string;
}) {
  const normalizedNumber = normalizeProcurementNumber(item.procurementNumber);
  const yearFromControl = extractYearFromControl(item.numeroControlePncp);

  if (normalizedNumber?.includes("/")) {
    return `Edital ${normalizedNumber}`;
  }

  if (normalizedNumber && yearFromControl) {
    return `Edital ${normalizedNumber}/${yearFromControl}`;
  }

  if (normalizedNumber) {
    return `Edital ${normalizedNumber}`;
  }

  const sequencialFromControl = extractSequencialFromControl(item.numeroControlePncp);
  if (sequencialFromControl && yearFromControl) {
    return `Edital ${sequencialFromControl}/${yearFromControl}`;
  }

  return `Controle ${item.numeroControlePncp}`;
}
function normalizeProcurementNumber(value: string | null) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  const withYear = trimmed.match(/(\d{1,8})\s*\/\s*(\d{4})/);

  if (withYear?.[1] && withYear[2]) {
    return `${Number(withYear[1])}/${withYear[2]}`;
  }

  const digits = trimmed.match(/\d+/g)?.join("");
  if (!digits) {
    return null;
  }

  return String(Number(digits));
}

function extractYearFromControl(controlNumber: string) {
  const match = controlNumber.match(/\/(\d{4})$/);
  return match?.[1] ?? null;
}

function extractSequencialFromControl(controlNumber: string) {
  const match = controlNumber.match(/-\d+-(\d+)\/\d{4}$/);

  if (!match?.[1]) {
    return null;
  }

  return String(Number(match[1]));
}
