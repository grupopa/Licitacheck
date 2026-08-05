export type OpportunityRecommendationBucket =
  | "high_priority"
  | "review_restrictions"
  | "out_of_profile"
  | "monitor"
  | "no_profile";
export type OpportunityRecommendationLevel = OpportunityRecommendationBucket;
export type OpportunityRecommendationLabel =
  | "Alta prioridade"
  | "Avaliar restrições"
  | "Fora do perfil"
  | "Monitorar"
  | "Sem perfil cadastrado";
export type OpportunityScoreConfidence = "high" | "medium" | "low";
export type OpportunityRiskTolerance = "low" | "medium" | "high";
export type OpportunityScoreSource = "pncp" | "analysis" | "pending" | "user_profile";
export type OpportunityRedFlagSeverity = "low" | "medium" | "high";

export type OpportunityScoreUserProfile = {
  businessSegments: string[];
  positiveKeywords: string[];
  negativeKeywords: string[];
  preferredTicketMin: number | null;
  preferredStates: string[];
  excludedCategories: string[];
  preferredCategories: string[];
  riskTolerance: OpportunityRiskTolerance;
  canHandleInstallation: boolean;
  canHandleSupport: boolean;
  canHandleRecurringContracts: boolean;
};

export type OpportunityScoreInput = {
  id: string;
  rawObject?: string | null;
  fullObject?: string | null;
  displayTitle: string;
  displaySubtitle?: string | null;
  objectText: string;
  itemDescription?: string | null;
  lotDescription?: string | null;
  portalSummary?: string | null;
  category?: string | null;
  normalizedObjectCategory?: string | null;
  isWeakObjectTitle: boolean;
  estimatedValue?: number | null;
  openingAt?: string | Date | null;
  closingAt?: string | Date | null;
  modality?: string | null;
  status?: string | null;
  editalAvailable?: boolean | null;
  source?: string | null;
  sourceConfidence?: "HIGH" | "MEDIUM" | "LOW" | string | null;
  portalStatus?: string | null;
  normalizedItemCount?: number | null;
  normalizedItemsQuality?: "HIGH" | "MEDIUM" | "LOW" | string | null;
  precomputedAdherenceScore?: number | null;
  precomputedAdherenceReasons?: string[] | null;
  aiRelevanceScore?: number | null;
  aiRelevanceJustification?: string | null;
  analysisStatus?: string | null;
  completedAnalysisSignals?: {
    riskScore?: number | null;
    executiveStatus?: string | null;
    readinessScore?: number | null;
    competitionLevel?: string | null;
  } | null;
};

export type OpportunityScoreBreakdown = {
  commercialFitScore: number;
  qualificationRiskScore: number;
  deadlineFeasibilityScore: number;
  competitionAgencyScore: number;
  strategicRelevanceScore: number;
};

export type OpportunityScoreBreakdownStatus = {
  commercialFit: "confirmed" | "partial" | "pending";
  qualificationRisk: "confirmed" | "partial" | "pending";
  deadlineFeasibility: "confirmed" | "partial" | "pending";
  competitionAgency: "confirmed" | "partial" | "pending";
  strategicRelevance: "confirmed" | "partial" | "pending";
};

export type OpportunityRedFlag = {
  type: string;
  label: string;
  severity: OpportunityRedFlagSeverity;
  source: OpportunityScoreSource;
  sourceReference?: string | null;
  sourceLabel?: string | null;
};

export type OpportunityLegacyScoreAliases = {
  adherenceScore: number;
  commercialScore: number;
  urgencyScore: number;
  riskScore: number;
  competitionScore: number;
  executionComplexityScore: number;
};

export type OpportunityScoreExplainability = {
  fit: string;
  deadline: string;
  value: string;
  risk: string;
  competition: string;
  execution: string;
};

export type OpportunityQuickScore = OpportunityScoreBreakdown & OpportunityLegacyScoreAliases & {
  licitaScore: number;
  totalScore: number;
  recommendationBucket: OpportunityRecommendationBucket;
  recommendationLevel: OpportunityRecommendationLevel;
  recommendationLabel: OpportunityRecommendationLabel;
  recommendationReason: string;
  confidenceLevel: OpportunityScoreConfidence;
  confidence: OpportunityScoreConfidence;
  confidenceReason: string;
  isHardBlock: boolean;
  hardBlockReason: string | null;
  positiveSignals: string[];
  attentionSignals: string[];
  cardTags: string[];
  shortWarning: string;
  explainability: OpportunityScoreExplainability;
  scoreBreakdown: OpportunityScoreBreakdown;
  scoreBreakdownStatus: OpportunityScoreBreakdownStatus;
  redFlags: OpportunityRedFlag[];
  missingInfo: string[];
  nextBestAction: string;
  missingFields: string[];
};

export type OpportunityScoreFeedbackAction =
  | "ANALYZE_CLICKED"
  | "SAVED_AS_INTERESTING"
  | "MARKED_OUT_OF_PROFILE"
  | "REMOVED_INTERESTING"
  | "REMOVED_OUT_OF_PROFILE"
  | "MANUAL_RECOMMENDATION_CHANGED"
  | "PARTICIPATED"
  | "WON"
  | "LOST";

export type OpportunityScoreFeedbackEvent = {
  eventId: string;
  opportunityId: string;
  action: OpportunityScoreFeedbackAction;
  scoreSnapshot: Pick<
    OpportunityQuickScore,
    "licitaScore" | "totalScore" | "recommendationLevel" | "recommendationLabel" | "confidence"
  >;
  reason?: string | null;
  createdAt: string;
};
