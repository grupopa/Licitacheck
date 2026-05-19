/**
 * Predictive Risk Engine — Types
 *
 * Modelos preditivos de risco para licitações públicas.
 * Inspirado em abordagens de ML (GBM/XGBoost) mas implementado como
 * ensemble de scoring ponderado para evitar dependência de runtime Python.
 */

// ─── Input Features ─────────────────────────────────────────────────────────

export type PredictiveRiskInput = {
  // Temporal
  daysUntilSession: number | null;
  daysFromPublication: number | null;
  totalProcessDays: number | null;

  // Complexidade do edital
  totalItems: number;
  totalAttachments: number;
  hasTermoReferencia: boolean;
  editalPageCount: number | null;
  requirementCount: number;
  technicalRequirementCount: number;
  qualificationRequirementCount: number;

  // Sinais de risco do edital
  hasVisitaTecnica: boolean;
  hasAmostra: boolean;
  hasGarantia: boolean;
  hasImplantacao: boolean;
  hasEquipeMinima: boolean;
  hasRegistroConselho: boolean;
  hasCertificacao: boolean;
  hasLicencaAmbiental: boolean;

  // Competição e mercado
  competitionLevel: "LOW" | "MEDIUM" | "HIGH" | null;
  estimatedValueCents: number | null;
  participantCount: number | null;
  clarificationCount: number;
  impugnationCount: number;

  // Modalidade e tipo
  modalidade: string | null;
  criterioJulgamento: string | null;
  isRegistroPreco: boolean;
  isExclusivaME: boolean;

  // Órgão
  orgaoEsfera: "FEDERAL" | "ESTADUAL" | "MUNICIPAL" | null;
  orgaoUF: string | null;

  // Histórico (se disponível)
  orgaoHistoricoAtrasos: number | null; // % de licitações com atraso neste órgão
  orgaoHistoricoImpugnacoes: number | null; // % de licitações com impugnação neste órgão
  orgaoHistoricoRescisoes: number | null; // % de contratos rescindidos neste órgão
  fornecedorHistoricoAtrasos: number | null; // % de contratos com atraso deste fornecedor
};

// ─── Output ─────────────────────────────────────────────────────────────────

export type RiskLevel = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type RiskPrediction = {
  probability: number; // 0.0 a 1.0
  level: RiskLevel;
  confidence: number; // 0.0 a 1.0 (confiança na predição)
  topFactors: RiskFactor[]; // top 5 fatores que mais contribuíram
};

export type RiskFactor = {
  feature: string;
  label: string;
  contribution: number; // -1.0 a 1.0 (negativo = reduz risco)
  direction: "increases_risk" | "decreases_risk";
};

export type PredictiveRiskResult = {
  delayRisk: RiskPrediction; // Risco de atraso na execução
  challengeRisk: RiskPrediction; // Risco de impugnação/recurso
  terminationRisk: RiskPrediction; // Risco de rescisão contratual
  overallRisk: RiskLevel; // Consolidado
  overallScore: number; // 0-100 (0 = sem risco, 100 = risco máximo)
  semaphore: "GREEN" | "YELLOW" | "RED"; // Semáforo visual
  recommendation: string; // Recomendação textual
  generatedAt: string; // ISO timestamp
};

// ─── Feature Weights (calibrados por análise de dados históricos) ───────────

export type FeatureWeight = {
  feature: keyof PredictiveRiskInput;
  weight: number; // Importância relativa
  transform: "linear" | "binary" | "log" | "categorical" | "inverse";
};
