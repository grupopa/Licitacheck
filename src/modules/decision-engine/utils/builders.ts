import {
  DecisionFinal,
  EvidenceType,
  OpportunityClassification,
  ReviewFlagType,
  RiskLevel,
  RiskType
} from "@/src/modules/decision-engine/domain/decision.enums";
import type {
  DecisionEngineInput,
  DecisionEngineOutput,
  DecisionEvidence,
  DecisionRecommendation,
  DecisionRisk,
  ReviewFlag
} from "@/src/modules/decision-engine/domain/decision.types";
import { buildDecisionHumanLayer } from "@/src/modules/decision-engine/utils/human-layer.builder";
import { clampScore, createDecisionId, normalizeStringArray, normalizeText } from "@/src/modules/decision-engine/utils/normalize";

export const DECISION_ENGINE_VERSION = "decision-engine.block-2";

export function createDecisionRisk(input: {
  type: RiskType;
  level: RiskLevel;
  title: string;
  description: string;
  affectedArea?: string;
  recommendation?: string;
  index?: number;
}): DecisionRisk {
  const title = normalizeText(input.title) || "Risco para revisar";

  return {
    id: createDecisionId("risk", `${input.type}-${title}`, input.index ?? 0),
    type: input.type,
    level: input.level,
    title,
    description: normalizeText(input.description) || title,
    ...(normalizeText(input.affectedArea) ? { affectedArea: normalizeText(input.affectedArea) } : {}),
    ...(normalizeText(input.recommendation) ? { recommendation: normalizeText(input.recommendation) } : {})
  };
}

export function createDecisionEvidence(input: {
  type: EvidenceType;
  title: string;
  description: string;
  sourceExcerpt?: string;
  weight?: number;
  index?: number;
}): DecisionEvidence {
  const title = normalizeText(input.title) || "Evidencia";

  return {
    id: createDecisionId("evidence", `${input.type}-${title}`, input.index ?? 0),
    type: input.type,
    title,
    description: normalizeText(input.description) || title,
    ...(normalizeText(input.sourceExcerpt) ? { sourceExcerpt: normalizeText(input.sourceExcerpt) } : {}),
    ...(typeof input.weight === "number" ? { weight: input.weight } : {})
  };
}

export function createReviewFlag(input: {
  type: ReviewFlagType;
  title: string;
  description: string;
  mandatory: boolean;
  index?: number;
}): ReviewFlag {
  const title = normalizeText(input.title) || "Revisao necessaria";

  return {
    id: createDecisionId("flag", `${input.type}-${title}`, input.index ?? 0),
    type: input.type,
    title,
    description: normalizeText(input.description) || title,
    mandatory: input.mandatory
  };
}

export function buildEmptyDecisionOutput(input: DecisionEngineInput = {}): DecisionEngineOutput {
  return {
    version: DECISION_ENGINE_VERSION,
    generatedAt: new Date().toISOString(),
    decision: DecisionFinal.REVISAR_MANUALMENTE,
    classification: OpportunityClassification.OPORTUNIDADE_DUVIDOSA,
    score: {
      opportunityScore: 0,
      riskScore: 0,
      adherenceScore: 0
    },
    headline: "Revisar antes de decidir",
    subheadline: "Dados obrigatórios ausentes bloqueiam a decisão",
    commercialVerdict: "Oportunidade limitada",
    executiveMessage:
      "A decisão está bloqueada por dados insuficientes. Informe texto do edital, objeto, requisitos, documentos e prazos antes de confirmar participação ou descarte.",
    nextAction: "Confirmar datas de proposta, sessão e entrega no edital",
    actionableChecks: ["Confirmar datas de proposta, sessão e entrega no edital"],
    additionalInsights: [],
    riskHighlights: [],
    executiveSummary:
      "Dados insuficientes bloqueiam a decisao automatica. A oportunidade exige revisao manual antes de qualquer recomendacao.",
    mainReasons: ["Entrada sem conteudo minimo para analise."],
    strengths: [],
    weaknesses: ["Conteudo insuficiente para avaliar objeto, risco, aderencia e recomendacao."],
    risks: [],
    evidences: [],
    reviewFlags: [
      createReviewFlag({
        type: ReviewFlagType.VALIDAR_EXIGENCIA_TECNICA,
        title: "Conteudo minimo da oportunidade ausente",
        description: "Informe texto do edital, resumo ou descricao do objeto antes de concluir a decisao.",
        mandatory: true
      })
    ],
    alerts: ["Analise criada com dados insuficientes."],
    recommendation: {
      nextStep: "Completar dados da oportunidade",
      actionSummary: "Adicionar texto base, objeto, resumo ou requisitos extraidos antes de decidir.",
      requiresHumanReview: true,
      recommendedPriority: "media"
    },
    confidence: 0,
    sourceType: input.sourceType,
    analysisId: input.analysisId,
    debug: {
      usedMock: true,
      notes: ["safe-default-output"]
    }
  };
}

function buildRecommendation(input: {
  decision: DecisionFinal;
  reviewFlags: ReviewFlag[];
  riskScore: number;
}): DecisionRecommendation {
  const requiresHumanReview =
    input.decision !== DecisionFinal.PARTICIPAR || input.reviewFlags.some((flag) => flag.mandatory);

  if (input.decision === DecisionFinal.PARTICIPAR) {
    return {
      nextStep: "Avancar para proposta",
      actionSummary:
        "Mobilizar proposta, documentacao e estrategia comercial mantendo conferencia operacional padrao.",
      requiresHumanReview: false,
      recommendedPriority: "alta"
    };
  }

  if (input.decision === DecisionFinal.PARTICIPAR_COM_RESSALVAS) {
    return {
      nextStep: "Avancar com controles",
      actionSummary:
        "Validar os pontos sinalizados antes de travar preco, margem, documentos e cronograma de envio.",
      requiresHumanReview,
      recommendedPriority: input.riskScore >= 58 ? "alta" : "media"
    };
  }

  if (input.decision === DecisionFinal.NAO_PARTICIPAR) {
    return {
      nextStep: "Nao priorizar participacao",
      actionSummary:
        "Registrar motivos de descarte e so reabrir a oportunidade se os riscos criticos forem removidos.",
      requiresHumanReview,
      recommendedPriority: "critica"
    };
  }

  return {
    nextStep: "Revisar manualmente",
    actionSummary:
      "Completar a leitura tecnica, documental e comercial antes de confirmar participacao ou descarte.",
    requiresHumanReview: true,
    recommendedPriority: input.riskScore >= 58 ? "alta" : "media"
  };
}

export function finalizeDecisionOutput(
  output: DecisionEngineOutput,
  input: DecisionEngineInput = {}
): DecisionEngineOutput {
  const risks = output.risks ?? [];
  const evidences = output.evidences ?? [];
  const reviewFlags = output.reviewFlags ?? [];
  const alerts = normalizeStringArray(output.alerts, 12);
  const score = {
    ...output.score,
    opportunityScore: clampScore(output.score.opportunityScore),
    riskScore: clampScore(output.score.riskScore),
    adherenceScore: clampScore(output.score.adherenceScore),
    ...(output.score.technicalScore != null
      ? { technicalScore: clampScore(output.score.technicalScore) }
      : {}),
    ...(output.score.documentalScore != null
      ? { documentalScore: clampScore(output.score.documentalScore) }
      : {}),
    ...(output.score.commercialScore != null
      ? { commercialScore: clampScore(output.score.commercialScore) }
      : {}),
    ...(output.score.strategicScore != null
      ? { strategicScore: clampScore(output.score.strategicScore) }
      : {})
  };
  const recommendation = output.recommendation.nextStep
    ? output.recommendation
    : buildRecommendation({
        decision: output.decision,
        reviewFlags,
        riskScore: score.riskScore
      });
  const confidence = clampScore(output.confidence);
  const normalizedOutput = {
    ...output,
    generatedAt: output.generatedAt || new Date().toISOString(),
    score,
    mainReasons: normalizeStringArray(output.mainReasons, 8),
    strengths: normalizeStringArray(output.strengths, 8),
    weaknesses: normalizeStringArray(output.weaknesses, 8),
    risks,
    evidences,
    reviewFlags,
    alerts,
    recommendation,
    confidence,
    additionalInsights: normalizeStringArray(output.additionalInsights, 8),
    riskHighlights: normalizeStringArray(output.riskHighlights, 8),
    sourceType: output.sourceType ?? input.sourceType,
    analysisId: output.analysisId ?? input.analysisId,
    debug: output.debug
      ? {
          usedMock: output.debug.usedMock,
          notes: normalizeStringArray(output.debug.notes, 10)
        }
      : undefined
  };

  return {
    ...normalizedOutput,
    ...buildDecisionHumanLayer(normalizedOutput, input)
  };
}
