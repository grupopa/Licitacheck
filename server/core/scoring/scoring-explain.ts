import type {
  OpportunityQuickScore,
  OpportunityRecommendationBucket,
  OpportunityRecommendationLabel,
  OpportunityRecommendationLevel,
  OpportunityScoreBreakdown,
  OpportunityScoreConfidence,
  OpportunityScoreExplainability
} from "./scoring-types";

export function resolveRecommendationLabel(level: OpportunityRecommendationLevel): OpportunityRecommendationLabel {
  if (level === "high_priority") return "Alta prioridade";
  if (level === "out_of_profile") return "Fora do perfil";
  if (level === "monitor") return "Monitorar";
  if (level === "no_profile") return "Sem perfil cadastrado";
  return "Avaliar restrições";
}

export function resolveRecommendationLevel(input: {
  licitaScore: number;
  confidence: OpportunityScoreConfidence;
  isHardBlock: boolean;
  hardBlockReason: string | null;
  isWeakObjectTitle: boolean;
  matchedNegativeCount: number;
  matchedPositiveCount: number;
  commercialFitScore: number;
  qualificationRiskScore: number;
  deadlineFeasibilityScore: number;
  missingInfoCount: number;
  editalAnalyzed: boolean;
  hasProfile: boolean;
}): OpportunityRecommendationBucket {
  // Sem CNPJ/perfil comercial cadastrado: não há base real para dizer se a
  // oportunidade é "aderente" ou "fora do perfil". Evita classificar com
  // fallback neutro (score 50) como se fosse uma avaliação real.
  if (!input.hasProfile) {
    return "no_profile";
  }

  if (input.hardBlockReason === "Fora do foco configurado") {
    return "out_of_profile";
  }

  if (input.isHardBlock) return "monitor";

  // Explicit negative keyword match → definitely out of profile (threshold 40)
  if (
    input.matchedNegativeCount > 0 &&
    input.matchedPositiveCount === 0 &&
    input.commercialFitScore < 40
  ) {
    return "out_of_profile";
  }

  if (input.confidence === "low") {
    return input.commercialFitScore < 38 ? "out_of_profile" : "monitor";
  }

  if (input.isWeakObjectTitle && input.matchedPositiveCount === 0) {
    return "monitor";
  }

  if (input.missingInfoCount >= 3) {
    return "monitor";
  }

  // Raise threshold to avoid mid-range scores (50-70) being classified as out_of_profile.
  // Previously 42 was too permissive; 50 requires genuine low compatibility.
  if (input.commercialFitScore < 50 && input.matchedPositiveCount === 0) {
    return "out_of_profile";
  }

  if (input.qualificationRiskScore < 58 || input.deadlineFeasibilityScore < 58) {
    return "review_restrictions";
  }

  if (input.licitaScore >= 78 && input.editalAnalyzed && input.qualificationRiskScore >= 68) {
    return "high_priority";
  }

  if (input.licitaScore >= 82 && input.qualificationRiskScore >= 72 && input.deadlineFeasibilityScore >= 72) {
    return "high_priority";
  }

  return "review_restrictions";
}

export function buildRecommendationReason(input: {
  level: OpportunityRecommendationLevel;
  breakdown: OpportunityScoreBreakdown;
  confidence: OpportunityScoreConfidence;
  hardBlockReason: string | null;
  missingInfo: string[];
  redFlagCount: number;
}) {
  if (input.level === "no_profile") {
    return "Cadastre um CNPJ no seu perfil para receber análise de aderência.";
  }

  const adherence = `${input.breakdown.commercialFitScore}% de aderência ao objeto`;

  if (input.hardBlockReason) {
    return `${adherence} • ${input.hardBlockReason}`;
  }

  if (input.confidence === "low") {
    return `${adherence} • dados insuficientes para conclusão`;
  }

  if (input.level === "high_priority") {
    return `${adherence} • prazo e valor favorecem revisão rápida`;
  }

  if (input.level === "monitor") {
    if (input.missingInfo.length > 0) return `${adherence} • informações pendentes`;
    return `${adherence} • acompanhar atualização da oportunidade`;
  }

  if (input.level === "out_of_profile") {
    return `${adherence} • sinais fortes de baixa aderência`;
  }

  if (input.breakdown.qualificationRiskScore < 60) return `${adherence} • habilitação exige validação`;
  if (input.breakdown.deadlineFeasibilityScore < 60) return `${adherence} • prazo de disputa apertado`;
  if (input.redFlagCount > 0) return `${adherence} • pontos de atenção no edital`;
  return `${adherence} • revisar restrições antes de decidir`;
}

export function buildShortWarning(input: {
  hardBlockReason: string | null;
  attentionSignals: string[];
  confidence: OpportunityScoreConfidence;
  level: OpportunityRecommendationLevel;
}) {
  if (input.level === "no_profile") {
    return "Cadastre um CNPJ para receber análise de aderência ao perfil.";
  }
  if (input.hardBlockReason) return input.hardBlockReason;
  if (input.attentionSignals.length > 0) return input.attentionSignals[0];
  if (input.confidence === "low") return "Dados pendentes: confirmar no PNCP ou no edital.";
  if (input.level === "high_priority") return "Revisar rapidamente e confirmar exigências no edital.";
  if (input.level === "monitor") return "Acompanhar atualização dos dados antes de decidir.";
  if (input.level === "out_of_profile") return "Baixa aderência ao perfil configurado.";
  return "Validar restrições antes de avançar.";
}

export function buildExplainability(input: {
  fit: string;
  deadline: string;
  value: string;
  risk: string;
  execution: string;
  competition: string;
}): OpportunityScoreExplainability {
  return {
    fit: input.fit,
    deadline: input.deadline,
    value: input.value,
    risk: input.risk,
    execution: input.execution,
    competition: input.competition
  };
}

export function buildDecisionTooltip(score: OpportunityQuickScore) {
  const breakdown = score.scoreBreakdown;
  return [
    `${score.recommendationLabel}: ${score.recommendationReason}.`,
    `LicitaScore ${score.licitaScore}/100 com ${formatConfidenceLabel(score.confidenceLevel)}.`,
    `Aderência ao objeto ${breakdown.commercialFitScore}; risco de habilitação ${breakdown.qualificationRiskScore}; prazo ${breakdown.deadlineFeasibilityScore}; órgão/concorrência ${breakdown.competitionAgencyScore}; estratégia ${breakdown.strategicRelevanceScore}.`,
    score.confidenceReason,
    score.explainability.fit,
    score.explainability.deadline,
    "A análise completa do edital pode alterar essa priorização; a recomendação orienta, não decide."
  ].join(" ");
}

export function formatConfidence(confidence: OpportunityScoreConfidence) {
  if (confidence === "high") return "alta";
  if (confidence === "low") return "baixa";
  return "média";
}

export function formatConfidenceLabel(confidence: OpportunityScoreConfidence) {
  if (confidence === "high") return "Alta confiança";
  if (confidence === "low") return "Baixa confiança";
  return "Média confiança";
}
