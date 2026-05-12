import type { StructuredFieldKey } from "@/server/services/structured-extraction/types";

export type CommercialAlertType = "risco" | "oportunidade" | "atencao";
export type CommercialImpact = "alto" | "medio" | "baixo";
export type CommercialVerdict = "PARTICIPAR" | "NÃO PARTICIPAR" | "ANALISAR";
export type CommercialLevel = "alto" | "medio" | "baixo";
export type CommercialComplexity = "alta" | "media" | "baixa";
export type CompetitionEstimate = "alta" | "media" | "baixa" | "desconhecida";

export type OperationalCapacity = "baixa" | "media" | "alta";

export type UserCommercialProfile = {
  areasOfExpertise: string[];
  averageTicketValue: number | null;
  minimumMarginPercent: number | null;
  operationalCapacity: OperationalCapacity;
  preferredKeywords?: string[];
  avoidedKeywords?: string[];
  preferredAgencies?: string[];
  restrictedAgencies?: string[];
};

export type TenderHistoryEntry = {
  objectSummary: string;
  agency: string | null;
  procedureType: string | null;
  estimatedValue: number | null;
  complexity: CommercialComplexity | null;
  decision: CommercialVerdict | "DESCARTADO" | "MONITORADO";
  result: "ganhou" | "perdeu" | "sem_resultado" | "nao_participou";
  marginPercent?: number | null;
};

export type TenderDecisionFeedback = {
  objectSummary: string;
  agency: string | null;
  participated: boolean;
  result: "ganhou" | "perdeu" | "sem_resultado" | "nao_participou";
  decisionAt?: string | Date | null;
  reason?: string | null;
  scoreAtDecision?: number | null;
};

export type CommercialAlert = {
  type: CommercialAlertType;
  impact: CommercialImpact;
  title: string;
  message: string;
  recommendedAction: string;
  confidence: number;
  source: {
    field?: StructuredFieldKey;
    page: number | null;
    sourceText: string;
  };
};

export type CommercialDecision = {
  verdict: CommercialVerdict;
  score: number;
  reasons: string[];
  risks: string[];
  justification: string;
  explanation: string;
};

export type GlobalTenderScore = {
  viability: number;
  riskLevel: CommercialLevel;
  complexity: CommercialComplexity;
  competitionEstimate: CompetitionEstimate;
  competitionConfidence: number;
};

export type CommercialUiSummary = {
  headline: string;
  mainHighlight: string;
  quickView: {
    valor: string;
    sessao: string;
    prazo: string;
  };
  conclusion: string;
};

export type RagRestrictionEvidence = {
  title: string;
  category: "tecnica" | "operacional" | "juridica" | "financeira";
  impact: CommercialImpact;
  warning: string;
  recommendedAction: string;
  sourceText: string;
  page: number | null;
  confidence: number;
};

export type FitScore = {
  score: number;
  tier: "alto" | "medio" | "baixo";
  matchedAreas: string[];
  matchedKeywords: string[];
  mismatches: string[];
  reasons: string[];
};

export type AdaptiveIntelligenceResult = {
  fitScore: FitScore;
  profileUsed: boolean;
  historyUsed: boolean;
  competitionSignals: {
    agencyHistory: {
      agency: string | null;
      total: number;
      wins: number;
      losses: number;
      winRate: number | null;
    };
    similarObjectHistory: {
      total: number;
      wins: number;
      losses: number;
      winRate: number | null;
    };
    valueBand: "abaixo_do_ticket" | "dentro_do_ticket" | "acima_do_ticket" | "sem_ticket";
    estimatedCompetition: CompetitionEstimate;
    confidence: number;
    reasons: string[];
  };
  decisionAdjustments: {
    scoreDelta: number;
    reasons: string[];
    risks: string[];
  };
  feedbackLearning: {
    feedbackUsed: boolean;
    scoreDelta: number;
    matchedFeedbackCount: number;
    positiveSignals: string[];
    negativeSignals: string[];
    explanation: string;
  };
};

export type DecisionExplanation = {
  summary: string;
  whyThisVerdict: string[];
  whatHelps: string[];
  whatCanGoWrong: string[];
  nextBestAction: string;
};

export type GoNoGoDimension = {
  score: number;
  reason: string;
};

export type GoNoGoScore = {
  total: number;
  tier: "alto" | "medio" | "baixo";
  objetoAderencia: GoNoGoDimension;
  riscoHabilitacao: GoNoGoDimension;
  viabilidadePrazo: GoNoGoDimension;
  competitividade: GoNoGoDimension;
  saudeContrato: GoNoGoDimension;
};

export type BusinessIntelligenceResult = {
  alerts: CommercialAlert[];
  decision: CommercialDecision;
  decisionExplanation: DecisionExplanation;
  globalScore: GlobalTenderScore;
  goNoGo: GoNoGoScore;
  uiSummary: CommercialUiSummary;
  adaptiveIntelligence: AdaptiveIntelligenceResult;
  ragValidation: {
    hiddenRequirements: RagRestrictionEvidence[];
    warnings: Array<{
      message: string;
      page: number | null;
      sourceText: string;
      confidence: number;
    }>;
  };
};
