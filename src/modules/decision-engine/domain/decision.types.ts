import type {
  DecisionFinal,
  EvidenceType,
  OpportunityClassification,
  ReviewFlagType,
  RiskLevel,
  RiskType
} from "@/src/modules/decision-engine/domain/decision.enums";

export type DecisionSourceType = "edital" | "item" | "lote" | "oportunidade";

export type DecisionPriority = "baixa" | "media" | "alta" | "critica";

export type DecisionDeadlineSet = {
  proposal?: string | null;
  session?: string | null;
  delivery?: string | null;
};

export type DecisionCompanyContext = {
  companyName?: string;
  cnpj?: string;
  businessProfile?: string[];
  preferredCategories?: string[];
  forbiddenCategories?: string[];
  capabilities?: string[];
  documentsAvailable?: string[];
  commercialConstraints?: {
    minMarginPercent?: number | null;
    maxDeliveryDays?: number | null;
    requiresManufacturerSupport?: boolean | null;
  };
};

export type DecisionEngineSignals = {
  commercialScore?: number | null;
  technicalScore?: number | null;
  documentalScore?: number | null;
  strategicScore?: number | null;
  clarificationCount?: number | null;
  impugnationCount?: number | null;
  missingQuantityCount?: number | null;
  requirementCount?: number | null;
  competitionLevel?: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW" | string | null;
  hasMarketEvidence?: boolean | null;
  sourceNotes?: string[];
};

export type DecisionEngineInput = {
  analysisId?: string;
  sourceType?: DecisionSourceType;
  rawText?: string;
  summary?: string;
  objectDescription?: string;
  organName?: string;
  modality?: string;
  estimatedValue?: number | null;
  deliveryLocation?: string | null;
  deadlines?: DecisionDeadlineSet;
  companyContext?: DecisionCompanyContext;
  extractedRequirements?: string[];
  extractedDocuments?: string[];
  extractedRisks?: string[];
  signals?: DecisionEngineSignals;
  metadata?: Record<string, unknown>;
};

export type DecisionScoreBreakdown = {
  opportunityScore: number;
  riskScore: number;
  adherenceScore: number;
  technicalScore?: number;
  documentalScore?: number;
  commercialScore?: number;
  strategicScore?: number;
};

export type DecisionRisk = {
  id: string;
  type: RiskType;
  level: RiskLevel;
  title: string;
  description: string;
  affectedArea?: string;
  recommendation?: string;
};

export type DecisionEvidence = {
  id: string;
  type: EvidenceType;
  title: string;
  description: string;
  sourceExcerpt?: string;
  weight?: number;
};

export type ReviewFlag = {
  id: string;
  type: ReviewFlagType;
  title: string;
  description: string;
  mandatory: boolean;
};

export type DecisionRecommendation = {
  nextStep: string;
  actionSummary: string;
  requiresHumanReview: boolean;
  recommendedPriority?: DecisionPriority;
};

export type DecisionEngineOutput = {
  version: string;
  generatedAt: string;
  decision: DecisionFinal;
  classification: OpportunityClassification;
  score: DecisionScoreBreakdown;
  headline: string;
  subheadline: string;
  commercialVerdict: string;
  executiveMessage: string;
  nextAction: string;
  actionableChecks: string[];
  additionalInsights: string[];
  riskHighlights: string[];
  executiveSummary: string;
  mainReasons: string[];
  strengths: string[];
  weaknesses: string[];
  risks: DecisionRisk[];
  evidences: DecisionEvidence[];
  reviewFlags: ReviewFlag[];
  alerts: string[];
  recommendation: DecisionRecommendation;
  confidence: number;
  sourceType?: string;
  analysisId?: string;
  debug?: {
    usedMock: boolean;
    notes?: string[];
  };
};
