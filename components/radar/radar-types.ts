// Tipos, constantes e enums do radar de oportunidades

export type RadarOpportunity = {
  numeroControlePncp: string;
  cnpj?: string | null;
  source: OpportunitySource;
  confidence: OpportunityConfidence;
  procurementNumber: string | null;
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingType: string | null;
  publicBiddingIdentitySource: string | null;
  publicBiddingIdentityConfidence: string | null;
  pncpControlNumber: string | null;
  pncpVisibleTitle: string | null;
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
  decisionAction?: "PRIORIZAR" | "ANALISAR" | "MONITORAR" | "SEM_PERFIL" | null;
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
  objectRaw?: string | null;
  objectClean?: string | null;
  objectSummary: string;
  objectCategory?: string | null;
  objectSubtype?: string | null;
  objectRemovedPrefix?: string | null;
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
  catalogMatchSource?: "CATMAT" | "CATSER" | "KEYWORD" | null;
  catalogMatchCode?: string | null;
  catalogMatchReason?: string | null;
  matchedAsPhrase?: boolean | null;
  analysisStatus?: AnalysisPipelineStatus;
  analysisId?: string | null;
};

export type OpportunitySource = "PNCP" | "DOU" | "DOE_SP" | "DOE_MG" | "QUERIDO_DIARIO" | "LICITANET" | "PORTAL"
  | "SC" | "AL" | "DF" | "MA" | "PI" | "SE" | "TO" | "MT" | "RO" | "MG" | "BA" | "PA" | "PE" | "PB"
  | "AM" | "RS" | "AC" | "AP" | "CE" | "ES" | "GO" | "MS" | "PR" | "RJ" | "RN" | "RR" | "SP"
  | "LICITARDIGITAL";
export type OpportunityConfidence = "HIGH" | "MEDIUM" | "LOW";
export type PortalEnrichmentStatus = "NONE" | "PENDING" | "ENRICHED" | "CANDIDATE" | "FAILED" | "DISABLED";
export type OpportunityItemDataQuality = "HIGH" | "MEDIUM" | "LOW";
export type OpportunityProcessingStage = "BASIC" | "ENRICHING" | "ENRICHED" | "ANALYZED";
export type OpportunityRiskLevel = "BAIXO" | "MEDIO" | "ALTO";
export type AnalysisPipelineStatus = "NOT_ANALYZED" | "PROCESSING" | "ANALYZED";

export type AnalysisPipelineState = {
  status: AnalysisPipelineStatus;
  analysisId: string | null;
};

export type RadarSearchStats = {
  openCount: number;
  closingSoonCount: number;
  highValueCount: number;
  totalEstimatedValue: number;
  prioritizeCount: number;
  avgDecisionConfidence: number;
  highConfidenceCount: number;
  actionDistribution: { PRIORIZAR: number; ANALISAR: number; MONITORAR: number };
};

export type RadarSearchResponse = {
  items: RadarOpportunity[];
  total: number;
  page: number;
  pageSize: number;
  stats?: RadarSearchStats | null;
  selectedCatalog?: CatalogSuggestion | null;
  expandedCatalogQuery?: string | null;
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

export type CatalogSuggestion = {
  type: "CATMAT" | "CATSER";
  code: number;
  description: string;
  groupCode: number | null;
  groupName: string | null;
  classCode: number | null;
  className: string | null;
  pdmCode?: number | null;
  pdmName?: string | null;
  serviceName?: string | null;
  score: number;
  equivalentTerms: string[];
};

export type RadarPreferences = {
  keywords: string;
  ufs: string[];
  modalities: string[];
  city: string;
  daysBack: number;
};

export type RadarBusinessProfile = {
  cnpj: string;
  additionalCnpjs?: string[];
  companyName: string | null;
  tradeName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeCodes?: string[];
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
  cnaeSegments?: string[];
  areasOfExpertise?: string[];
  averageTicketValueCents?: number | null;
  avoidedKeywords?: string[];
  locationCity?: string | null;
  locationUf?: string | null;
  proximityKm?: number | null;
  warning?: string | null;
  lastCnpjSyncAt?: string | null;
};

export type RadarPreferencesPayload = {
  preferences?: Partial<RadarPreferences>;
  businessProfile?: RadarBusinessProfile | null;
};

export type RadarMagicResponse = {
  ok?: boolean;
  error?: string;
  preferences?: Partial<RadarPreferences>;
  businessProfile?: RadarBusinessProfile | null;
  preview?: {
    total: number;
    count: number;
  };
  proximityKm?: number | null;
};

export type FilterMode =
  | "estado"
  | "cidade"
  | "modalidade"
  | "top50"
  | "favoritos"
  | "preferencias";

export type RadarSortOption =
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

export type RadarViewMode = "grid" | "list" | "timeline" | "map";
export type RadarResultScope = "all" | "saved" | "rejected";
export type RadarQuickPreset =
  | "all"
  | "open"
  | "critical"
  | "high_value"
  | "without_value"
  | "prioritize_ai"
  | "analyze_ai"
  | "risk_ai"
  | "monitor_ai"
  | "high_confidence_ai";

export type RadarSearchSnapshot = {
  query: string;
  uf: string;
  city: string;
  modality: string;
  daysBack: string;
  ufs: string[];
  modalities: string[];
  selectedCatalog?: CatalogSuggestion | null;
};

export type PersistedRadarSearchState = RadarSearchSnapshot & {
  filterMode: FilterMode;
  page: number;
};

export type PersistedRadarResponseCache = {
  searchKey: string;
  savedAt: string;
  response: RadarSearchResponse;
};

export type ImportExperienceStage = "importing" | "success" | "error";

// ── Constantes ──

export const RADAR_DEFAULT_DAYS_BACK = 30;
export const RADAR_SEARCH_CACHE_TTL_MS = 1000 * 60 * 5;
export const RADAR_SEARCH_PAGE_SIZE = 60;
export const RADAR_PAGE_SIZE_OPTIONS = [30, 60, 100] as const;
export type RadarPageSizeOption = (typeof RADAR_PAGE_SIZE_OPTIONS)[number];

export const FAVORITES_STORAGE_KEY = "licitacheck-radar-favorites";
export const REJECTED_STORAGE_KEY = "licitacheck-radar-rejected";
export const PREFERENCES_STORAGE_KEY = "licitacheck-radar-preferences";
export const VIEW_MODE_STORAGE_KEY = "licitacheck-radar-view-mode";
export const VIEW_MODE_MOBILE_STORAGE_KEY = "licitacheck-radar-view-mode-mobile";
export const SEARCH_STATE_STORAGE_KEY = "licitacheck-radar-search-state";
export const SEARCH_RESPONSE_STORAGE_KEY = "licitacheck-radar-search-response";

export const radarModalityOptions = [
  "Pregão Eletrônico",
  "Pregão Presencial",
  "Concorrência",
  "Dispensa",
  "Inexigibilidade",
  "Credenciamento",
  "Manifestação de Interesse",
  "Pré-qualificação",
  "Leilão Eletrônico",
  "Leilão Presencial",
  "Leilão",
  "Concurso",
  "Diálogo Competitivo"
];

export const radarSortOptions: Array<{ value: RadarSortOption; label: string }> = [
  { value: "relevance", label: "Relevância da busca" },
  { value: "decision_confidence", label: "Maior confiança da recomendação" },
  { value: "profile_fit", label: "Maior compatibilidade com meu perfil" },
  { value: "recent", label: "Mais recente primeiro" },
  { value: "oldest", label: "Mais antiga primeiro" },
  { value: "nearest", label: "Mais próximas da minha base" },
  { value: "opening_soon", label: "Abertura mais próxima" },
  { value: "opening_late", label: "Abertura mais distante" },
  { value: "highest_value", label: "Maior valor" },
  { value: "lowest_value", label: "Menor valor" },
  { value: "agency_az", label: "Órgão (A-Z)" }
];

export const importExperienceSteps: Array<{
  stage: Exclude<ImportExperienceStage, "error" | "success">;
  label: string;
}> = [
  { stage: "importing", label: "Enviando edital para a fila de análise" }
];

export const defaultRadarState: RadarSearchResponse = {
  items: [],
  total: 0,
  page: 1,
  pageSize: RADAR_SEARCH_PAGE_SIZE
};

export const defaultPreferences: RadarPreferences = {
  keywords: "",
  ufs: [],
  modalities: [],
  city: "",
  daysBack: RADAR_DEFAULT_DAYS_BACK
};
