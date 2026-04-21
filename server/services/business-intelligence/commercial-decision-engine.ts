import { normalizeSearchText } from "@/lib/text";
import { buildAdaptiveIntelligence } from "@/server/services/business-intelligence/adaptive-intelligence";
import type { ParsedRequirement } from "@/server/services/parser/types";
import type {
  AdaptiveIntelligenceResult,
  BusinessIntelligenceResult,
  CommercialAlert,
  CommercialImpact,
  CommercialLevel,
  CommercialVerdict,
  CompetitionEstimate,
  DecisionExplanation,
  GlobalTenderScore,
  RagRestrictionEvidence,
  TenderDecisionFeedback,
  TenderHistoryEntry,
  UserCommercialProfile
} from "@/server/services/business-intelligence/types";
import type { StructuredExtractionResult, StructuredFieldKey } from "@/server/services/structured-extraction/types";

type BuildInput = {
  structured: StructuredExtractionResult;
  requirements?: {
    fiscal: ParsedRequirement[];
    technical: ParsedRequirement[];
    economic: ParsedRequirement[];
    legal: ParsedRequirement[];
    other: ParsedRequirement[];
  };
  ragRestrictions?: RagRestrictionEvidence[];
  userProfile?: UserCommercialProfile | null;
  history?: TenderHistoryEntry[] | null;
  feedbackHistory?: TenderDecisionFeedback[] | null;
};

const NOT_FOUND = "Não localizado com segurança no edital.";

function clamp(value: number) {
  return Math.max(0, Math.min(1, Number(value.toFixed(3))));
}

function asText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function fieldText(structured: StructuredExtractionResult, key: StructuredFieldKey) {
  const field = structured.fields[key];
  return asText(field.rawValue) || asText(field.value);
}

function sourceFromField(structured: StructuredExtractionResult, key: StructuredFieldKey) {
  const field = structured.fields[key];
  return {
    field: key,
    page: field.page,
    sourceText: field.sourceText
  };
}

function impactWeight(impact: CommercialImpact) {
  if (impact === "alto") return 0.2;
  if (impact === "medio") return 0.11;
  return 0.05;
}

function pushAlert(alerts: CommercialAlert[], alert: CommercialAlert) {
  const key = `${alert.type}:${alert.title}:${alert.source.page}:${alert.source.sourceText.slice(0, 80)}`;
  if (alerts.some((existing) => `${existing.type}:${existing.title}:${existing.source.page}:${existing.source.sourceText.slice(0, 80)}` === key)) {
    return;
  }
  alerts.push(alert);
}

function parseMoney(value: string) {
  const normalized = value.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function daysBetweenNow(dateValue: string) {
  const match = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00-03:00`);
  const today = new Date("2026-04-21T00:00:00-03:00");
  return Math.ceil((date.getTime() - today.getTime()) / 86_400_000);
}

function buildAdvancedAlerts(input: BuildInput) {
  const alerts: CommercialAlert[] = [];
  const { structured } = input;

  for (const alert of structured.diagnostics.alerts) {
    const impact: CommercialImpact =
      alert.type === "risco" ? "alto" : alert.type === "oportunidade" ? "medio" : "baixo";
    pushAlert(alerts, {
      type: alert.type,
      impact,
      title: alert.title,
      message: alert.message,
      recommendedAction:
        alert.type === "risco"
          ? "Validar o trecho no edital antes de decidir preço, habilitação ou participação."
          : alert.type === "oportunidade"
            ? "Avaliar aderência comercial e preparar proposta com prioridade."
            : "Conferir a evidência no edital e manter acompanhamento.",
      confidence: alert.confidence,
      source: {
        field: alert.field,
        page: alert.page,
        sourceText: alert.sourceText
      }
    });
  }

  for (const [field, conflicts] of Object.entries(structured.diagnostics.fieldConflicts)) {
    for (const conflict of conflicts ?? []) {
      pushAlert(alerts, {
        type: "risco",
        impact: conflict.severity === "high" ? "alto" : conflict.severity === "medium" ? "medio" : "baixo",
        title: `Conflito no campo ${field}`,
        message: `O extrator encontrou candidato alternativo para ${field}: "${String(conflict.alternativeValue)}".`,
        recommendedAction: "Conferir as duas evidências antes de assumir este dado na decisão comercial.",
        confidence: 0.86,
        source: {
          field: field as StructuredFieldKey,
          page: conflict.alternativePage,
          sourceText: conflict.alternativeSourceText
        }
      });
    }
  }

  const sessionStart = fieldText(structured, "sessao_inicio");
  const daysToSession = daysBetweenNow(sessionStart);
  if (typeof daysToSession === "number" && daysToSession >= 0 && daysToSession <= 3) {
    pushAlert(alerts, {
      type: "risco",
      impact: "alto",
      title: "Prazo curto para decisão",
      message: `A sessão/lances ocorre em ${daysToSession} dia(s), reduzindo tempo para cotação, documentos e aprovação interna.`,
      recommendedAction: "Acionar responsável comercial e jurídico imediatamente ou classificar como análise expressa.",
      confidence: 0.9,
      source: sourceFromField(structured, "sessao_inicio")
    });
  }

  if (fieldText(structured, "exclusivo_me_epp").toLowerCase() === "sim") {
    pushAlert(alerts, {
      type: "oportunidade",
      impact: "medio",
      title: "Concorrência potencialmente menor",
      message: "A participação exclusiva ME/EPP pode reduzir a competição ampla se a empresa for elegível.",
      recommendedAction: "Confirmar enquadramento ME/EPP e priorizar proposta se houver aderência técnica.",
      confidence: structured.fields.exclusivo_me_epp.confidence,
      source: sourceFromField(structured, "exclusivo_me_epp")
    });
  }

  const habilitacao = normalizeSearchText(`${fieldText(structured, "habilitacao_resumo")} ${structured.diagnostics.alerts.map((alert) => alert.sourceText).join(" ")}`);
  const technicalRestrictionPatterns: Array<[RegExp, string, string]> = [
    [/crea|cau|responsavel tecnico|registro em conselho/, "Restrição técnica profissional", "Confirmar disponibilidade de responsável técnico e registro profissional válido."],
    [/visita tecnica|vistoria/, "Visita técnica ou vistoria", "Verificar se a visita é obrigatória, prazo de agendamento e impacto logístico."],
    [/atestado de capacidade|comprovacao de aptidao/, "Atestado técnico exigido", "Separar atestados compatíveis com objeto, quantitativos e prazos exigidos."],
    [/subcontratacao.{0,80}(vedad|proibid|nao permitid)/, "Subcontratação vedada", "Validar se a execução integral pode ser assumida internamente."]
  ];
  for (const [pattern, title, recommendedAction] of technicalRestrictionPatterns) {
    if (!pattern.test(habilitacao)) continue;
    pushAlert(alerts, {
      type: "risco",
      impact: title.includes("CREA") || title.includes("técnica") ? "alto" : "medio",
      title,
      message: "Foi localizada exigência que pode afetar habilitação, operação ou capacidade de execução.",
      recommendedAction,
      confidence: 0.82,
      source: sourceFromField(structured, "habilitacao_resumo")
    });
  }

  for (const restriction of input.ragRestrictions ?? []) {
    pushAlert(alerts, {
      type: "risco",
      impact: restriction.impact,
      title: restriction.title,
      message: restriction.warning,
      recommendedAction: restriction.recommendedAction,
      confidence: restriction.confidence,
      source: {
        page: restriction.page,
        sourceText: restriction.sourceText
      }
    });
  }

  return alerts.sort((left, right) => impactWeight(right.impact) - impactWeight(left.impact) || right.confidence - left.confidence);
}

function estimateComplexity(alerts: CommercialAlert[], input: BuildInput): GlobalTenderScore["complexity"] {
  const requirementCount = Object.values(input.requirements ?? {}).flat().length;
  const highRiskCount = alerts.filter((alert) => alert.type === "risco" && alert.impact === "alto").length;
  if (highRiskCount >= 2 || requirementCount >= 8) return "alta";
  if (highRiskCount >= 1 || requirementCount >= 3 || alerts.some((alert) => /t[eé]cnic|vistoria|crea|atestado/i.test(alert.title))) return "media";
  return "baixa";
}

function estimateCompetition(structured: StructuredExtractionResult, alerts: CommercialAlert[]): CompetitionEstimate {
  const exclusive = fieldText(structured, "exclusivo_me_epp").toLowerCase();
  const criterion = normalizeSearchText(fieldText(structured, "criterio_julgamento"));
  const mode = normalizeSearchText(fieldText(structured, "modo_disputa"));

  if (exclusive === "sim") return "baixa";
  if (/maior desconto|menor preco/.test(criterion) && /aberto/.test(mode)) return "alta";
  if (/menor preco/.test(criterion) || alerts.some((alert) => alert.type === "oportunidade")) return "media";
  return "desconhecida";
}

function levelFromRisk(alerts: CommercialAlert[]): CommercialLevel {
  const riskPoints = alerts
    .filter((alert) => alert.type === "risco")
    .reduce((total, alert) => total + impactWeight(alert.impact), 0);
  if (riskPoints >= 0.42) return "alto";
  if (riskPoints >= 0.18) return "medio";
  return "baixo";
}

function buildGlobalScore(input: BuildInput, alerts: CommercialAlert[], adaptive?: AdaptiveIntelligenceResult): GlobalTenderScore {
  const positivePoints = alerts
    .filter((alert) => alert.type === "oportunidade")
    .reduce((total, alert) => total + impactWeight(alert.impact), 0);
  const riskPoints = alerts
    .filter((alert) => alert.type === "risco")
    .reduce((total, alert) => total + impactWeight(alert.impact), 0);
  const confidencePenalty = Math.max(0, 0.72 - input.structured.confidence) * 0.3;
  const viability = clamp(0.62 + positivePoints - riskPoints - confidencePenalty + (adaptive?.decisionAdjustments.scoreDelta ?? 0));
  const competitionEstimate = adaptive?.competitionSignals.estimatedCompetition ?? estimateCompetition(input.structured, alerts);

  return {
    viability,
    riskLevel: levelFromRisk(alerts),
    complexity: estimateComplexity(alerts, input),
    competitionEstimate,
    competitionConfidence: adaptive?.competitionSignals.confidence ?? 0.42
  };
}

function buildDecision(input: BuildInput, alerts: CommercialAlert[], globalScore: GlobalTenderScore, adaptive?: AdaptiveIntelligenceResult) {
  const positives: string[] = [];
  const risks = alerts
    .filter((alert) => alert.type === "risco")
    .slice(0, 5)
    .map((alert) => `${alert.title}: ${alert.message}`);

  if (fieldText(input.structured, "valor_estimado")) {
    positives.push(`Valor estimado localizado: ${fieldText(input.structured, "valor_estimado")}.`);
  }
  if (fieldText(input.structured, "sessao_inicio")) {
    positives.push(`Sessão/lances identificados: ${fieldText(input.structured, "sessao_inicio")}.`);
  }
  if (fieldText(input.structured, "exclusivo_me_epp").toLowerCase() === "sim") {
    positives.push("Edital indica participação exclusiva ME/EPP, possível oportunidade competitiva.");
  }
  if (fieldText(input.structured, "objeto")) {
    positives.push("Objeto localizado com evidência estruturada.");
  }
  for (const reason of adaptive?.decisionAdjustments.reasons ?? []) {
    positives.push(reason);
  }
  for (const risk of adaptive?.decisionAdjustments.risks ?? []) {
    risks.push(`Fit com perfil: ${risk}`);
  }

  const score = globalScore.viability;
  const verdict: CommercialVerdict =
    score >= 0.68 && globalScore.riskLevel !== "alto" && adaptive?.fitScore.tier !== "baixo"
      ? "PARTICIPAR"
      : score <= 0.38 || adaptive?.fitScore.tier === "baixo" || (globalScore.riskLevel === "alto" && globalScore.complexity === "alta")
        ? "NÃO PARTICIPAR"
        : "ANALISAR";

  const justification =
    verdict === "PARTICIPAR"
      ? `O edital apresenta dados críticos rastreados, risco comercial controlável e fit ${adaptive?.fitScore.tier ?? "não personalizado"} com o perfil informado; recomenda-se avançar com validação documental e proposta.`
      : verdict === "NÃO PARTICIPAR"
        ? `O edital concentra riscos, baixa aderência ao perfil ou complexidade alta que reduzem a viabilidade comercial sem validação prévia robusta.`
        : `Há oportunidade, mas existem riscos, lacunas ou fit ${adaptive?.fitScore.tier ?? "não personalizado"} que exigem conferência antes da decisão final.`;

  return {
    verdict,
    score,
    reasons: positives.slice(0, 5),
    risks,
    justification,
    explanation: `${verdict}: ${justification} Score ${Math.round(score * 100)}%, fit ${adaptive?.fitScore.tier ?? "não personalizado"} e risco ${globalScore.riskLevel}.`
  };
}

function buildDecisionExplanation(input: {
  decision: ReturnType<typeof buildDecision>;
  globalScore: GlobalTenderScore;
  adaptive: AdaptiveIntelligenceResult;
  alerts: CommercialAlert[];
}): DecisionExplanation {
  const feedback = input.adaptive.feedbackLearning;
  const why = [
    `Score comercial de ${Math.round(input.decision.score * 100)}%.`,
    `Fit com perfil ${input.adaptive.fitScore.tier} (${Math.round(input.adaptive.fitScore.score * 100)}%).`,
    `Risco ${input.globalScore.riskLevel} e complexidade ${input.globalScore.complexity}.`,
    feedback.feedbackUsed ? feedback.explanation : "Sem feedback real parecido suficiente para mudar fortemente a recomendação."
  ];
  const whatHelps = [
    ...input.decision.reasons,
    ...feedback.positiveSignals
  ].slice(0, 6);
  const whatCanGoWrong = [
    ...input.decision.risks,
    ...feedback.negativeSignals,
    ...input.alerts.filter((alert) => alert.type === "risco").slice(0, 2).map((alert) => alert.message)
  ].slice(0, 6);
  const nextBestAction =
    input.decision.verdict === "PARTICIPAR"
      ? "Validar documentação crítica e iniciar precificação."
      : input.decision.verdict === "NÃO PARTICIPAR"
        ? "Registrar motivo da recusa e usar esse feedback para melhorar próximas recomendações."
        : "Conferir riscos destacados e decidir participação após validação comercial/jurídica.";

  return {
    summary: input.decision.explanation,
    whyThisVerdict: why,
    whatHelps,
    whatCanGoWrong,
    nextBestAction
  };
}

function buildCommercialSummary(input: BuildInput, alerts: CommercialAlert[], globalScore: GlobalTenderScore, decision: ReturnType<typeof buildDecision>, adaptive?: AdaptiveIntelligenceResult) {
  const object = fieldText(input.structured, "objeto") || "Objeto não localizado com segurança.";
  const value = fieldText(input.structured, "valor_estimado") || NOT_FOUND;
  const session = fieldText(input.structured, "sessao_inicio") || NOT_FOUND;
  const proposalEnd = fieldText(input.structured, "propostas_fim") || NOT_FOUND;
  const topAlert = alerts[0];

  return {
    headline: `${decision.verdict}: ${object.slice(0, 120)}${object.length > 120 ? "..." : ""}`,
    mainHighlight: topAlert
      ? `${topAlert.title}: ${topAlert.message}`
      : "Edital sem alerta comercial crítico identificado automaticamente.",
    quickView: {
      valor: value,
      sessao: session,
      prazo: proposalEnd
    },
    conclusion: `Viabilidade ${Math.round(globalScore.viability * 100)}%, fit ${Math.round((adaptive?.fitScore.score ?? 0) * 100)}%, risco ${globalScore.riskLevel}, complexidade ${globalScore.complexity} e competição estimada ${globalScore.competitionEstimate}. ${decision.justification}`
  };
}

export function buildBusinessIntelligence(input: BuildInput): BusinessIntelligenceResult {
  const alerts = buildAdvancedAlerts(input);
  const baselineComplexity = estimateComplexity(alerts, input);
  const baselineCompetition = estimateCompetition(input.structured, alerts);
  const adaptiveIntelligence = buildAdaptiveIntelligence({
    structured: input.structured,
    complexity: baselineComplexity,
    baseCompetition: baselineCompetition,
    userProfile: input.userProfile,
    history: input.history,
    feedbackHistory: input.feedbackHistory
  });
  const globalScore = buildGlobalScore(input, alerts, adaptiveIntelligence);
  const decision = buildDecision(input, alerts, globalScore, adaptiveIntelligence);
  const decisionExplanation = buildDecisionExplanation({
    decision,
    globalScore,
    adaptive: adaptiveIntelligence,
    alerts
  });
  const uiSummary = buildCommercialSummary(input, alerts, globalScore, decision, adaptiveIntelligence);
  const ragRestrictions = input.ragRestrictions ?? [];

  return {
    alerts,
    decision,
    decisionExplanation,
    globalScore,
    uiSummary,
    adaptiveIntelligence,
    ragValidation: {
      hiddenRequirements: ragRestrictions,
      warnings: ragRestrictions.map((restriction) => ({
        message: restriction.warning,
        page: restriction.page,
        sourceText: restriction.sourceText,
        confidence: restriction.confidence
      }))
    }
  };
}
