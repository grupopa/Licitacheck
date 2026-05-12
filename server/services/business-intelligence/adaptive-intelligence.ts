import { normalizeSearchText } from "@/lib/text";
import type {
  AdaptiveIntelligenceResult,
  CommercialComplexity,
  CompetitionEstimate,
  TenderDecisionFeedback,
  TenderHistoryEntry,
  UserCommercialProfile
} from "@/server/services/business-intelligence/types";
import type { StructuredExtractionResult } from "@/server/services/structured-extraction/types";

type AdaptiveInput = {
  structured: StructuredExtractionResult;
  complexity: CommercialComplexity;
  baseCompetition: CompetitionEstimate;
  userProfile?: UserCommercialProfile | null;
  history?: TenderHistoryEntry[] | null;
  feedbackHistory?: TenderDecisionFeedback[] | null;
};

const STOPWORDS = new Set([
  "para",
  "com",
  "dos",
  "das",
  "servico",
  "servicos",
  "contratacao",
  "aquisicao",
  "fornecimento",
  "empresa",
  "especializada"
]);

function clamp(value: number) {
  return Math.max(0, Math.min(1, Number(value.toFixed(3))));
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function fieldText(structured: StructuredExtractionResult, key: keyof StructuredExtractionResult["fields"]) {
  const field = structured.fields[key];
  return text(field.rawValue) || text(field.value);
}

function tokenize(value: string, maxTokens = 48) {
  const normalized = normalizeSearchText(value);
  if (!normalized) return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const token of normalized.split(" ")) {
    if (token.length < 4 || STOPWORDS.has(token) || seen.has(token)) continue;
    seen.add(token);
    tokens.push(token);
    if (tokens.length >= maxTokens) break;
  }
  return tokens;
}

function parseMoney(value: string) {
  const parsed = Number(value.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function valueBand(estimatedValue: number | null, averageTicket: number | null) {
  if (!estimatedValue || !averageTicket) return "sem_ticket" as const;
  if (estimatedValue < averageTicket * 0.45) return "abaixo_do_ticket" as const;
  if (estimatedValue > averageTicket * 1.8) return "acima_do_ticket" as const;
  return "dentro_do_ticket" as const;
}

function winRate(entries: TenderHistoryEntry[]) {
  const wins = entries.filter((entry) => entry.result === "ganhou").length;
  const losses = entries.filter((entry) => entry.result === "perdeu").length;
  const total = wins + losses;
  return {
    total: entries.length,
    wins,
    losses,
    winRate: total > 0 ? Number((wins / total).toFixed(3)) : null
  };
}

function objectSimilarity(leftTokens: string[], rightText: string) {
  const right = normalizeSearchText(rightText);
  if (leftTokens.length === 0 || !right) return 0;
  const hits = leftTokens.filter((token) => right.includes(token)).length;
  return hits / leftTokens.length;
}

function buildFeedbackLearning(input: {
  feedbackHistory: TenderDecisionFeedback[];
  objectTokens: string[];
  agency: string | null;
}) {
  const normalizedAgency = normalizeSearchText(input.agency ?? "");
  const matched = input.feedbackHistory.filter((feedback) => {
    const similarity = objectSimilarity(input.objectTokens, feedback.objectSummary);
    const feedbackAgency = normalizeSearchText(feedback.agency ?? "");
    const agencyMatch = normalizedAgency && feedbackAgency && (normalizedAgency.includes(feedbackAgency) || feedbackAgency.includes(normalizedAgency));
    return similarity >= 0.28 || Boolean(agencyMatch);
  });
  let scoreDelta = 0;
  const positiveSignals: string[] = [];
  const negativeSignals: string[] = [];

  for (const feedback of matched.slice(0, 8)) {
    const similarity = objectSimilarity(input.objectTokens, feedback.objectSummary);
    const weight = similarity >= 0.45 ? 1 : 0.65;

    if (feedback.participated && feedback.result === "ganhou") {
      scoreDelta += 0.08 * weight;
      positiveSignals.push(`Você já ganhou edital parecido: ${feedback.objectSummary.slice(0, 90)}.`);
    } else if (feedback.participated && feedback.result === "perdeu") {
      scoreDelta -= 0.06 * weight;
      negativeSignals.push(`Você já participou e perdeu caso parecido: ${feedback.objectSummary.slice(0, 90)}.`);
    } else if (!feedback.participated && feedback.result === "nao_participou") {
      scoreDelta -= 0.025 * weight;
      negativeSignals.push(`Edital parecido foi descartado anteriormente: ${feedback.objectSummary.slice(0, 90)}.`);
    }
  }

  const delta = Math.max(-0.18, Math.min(0.18, Number(scoreDelta.toFixed(3))));
  return {
    feedbackUsed: matched.length > 0,
    scoreDelta: delta,
    matchedFeedbackCount: matched.length,
    positiveSignals: positiveSignals.slice(0, 4),
    negativeSignals: negativeSignals.slice(0, 4),
    explanation:
      matched.length === 0
        ? "Ainda não há feedback real parecido suficiente para recalibrar este edital."
        : `Score ajustado com ${matched.length} feedback(s) real(is) parecido(s) de participação/resultado.`
  };
}

function estimateFromHistory(input: {
  baseCompetition: CompetitionEstimate;
  agencyWinRate: number | null;
  similarWinRate: number | null;
  valueBand: ReturnType<typeof valueBand>;
  complexity: CommercialComplexity;
  historyCount: number;
}) {
  let competition: CompetitionEstimate = input.baseCompetition;
  const reasons: string[] = [];
  let confidence = input.historyCount > 0 ? 0.58 : 0.35;

  if (input.agencyWinRate !== null) {
    confidence += 0.12;
    if (input.agencyWinRate >= 0.55) {
      competition = "media";
      reasons.push("Histórico positivo no órgão reduz incerteza competitiva.");
    } else if (input.agencyWinRate <= 0.2) {
      competition = "alta";
      reasons.push("Histórico fraco no órgão sugere competição ou barreira maior.");
    }
  }

  if (input.similarWinRate !== null) {
    confidence += 0.15;
    if (input.similarWinRate >= 0.55 && competition !== "alta") {
      competition = "baixa";
      reasons.push("Histórico em objetos similares indica boa competitividade.");
    } else if (input.similarWinRate <= 0.2) {
      competition = "alta";
      reasons.push("Histórico ruim em objetos similares aumenta a estimativa de competição.");
    }
  }

  if (input.valueBand === "acima_do_ticket") {
    competition = competition === "baixa" ? "media" : "alta";
    reasons.push("Valor acima do ticket médio tende a atrair concorrentes maiores.");
  }

  if (input.complexity === "alta" && competition === "baixa") {
    competition = "media";
    reasons.push("Complexidade alta reduz concorrentes simples, mas eleva barreira operacional.");
  }

  return {
    estimatedCompetition: competition,
    confidence: clamp(confidence),
    reasons
  };
}

/**
 * Computes a feedback-based score delta for a given object/agency pair.
 * Returns a value in [-0.18, 0.18] representing a fractional adjustment
 * (multiply by 100 to apply to a 0–100 GoNoGo score).
 */
export function computeFeedbackScoreDelta(input: {
  feedbackHistory: TenderDecisionFeedback[];
  objectSummary: string;
  agency: string | null;
}): number {
  const objectTokens = tokenize(input.objectSummary);
  const learning = buildFeedbackLearning({
    feedbackHistory: input.feedbackHistory,
    objectTokens,
    agency: input.agency
  });
  return learning.scoreDelta;
}

export function buildAdaptiveIntelligence(input: AdaptiveInput): AdaptiveIntelligenceResult {
  const profile = input.userProfile ?? null;
  const history = input.history ?? [];
  const feedbackHistory = input.feedbackHistory ?? [];
  const object = fieldText(input.structured, "objeto");
  const agency = fieldText(input.structured, "orgao") || null;
  const procedureType = fieldText(input.structured, "tipo_procedimento") || null;
  const estimatedValue = parseMoney(fieldText(input.structured, "valor_estimado"));
  const objectTokens = tokenize(object);
  const profileAreas = (profile?.areasOfExpertise ?? []).map((area) => normalizeSearchText(area)).filter(Boolean);
  const preferredKeywords = (profile?.preferredKeywords ?? []).map((keyword) => normalizeSearchText(keyword)).filter(Boolean);
  const avoidedKeywords = (profile?.avoidedKeywords ?? []).map((keyword) => normalizeSearchText(keyword)).filter(Boolean);
  const searchable = normalizeSearchText(object);

  const matchedAreas = profileAreas.filter((area) => searchable.includes(area) || area.split(" ").some((token) => objectTokens.includes(token)));
  const matchedKeywords = preferredKeywords.filter((keyword) => searchable.includes(keyword));
  const avoidedMatches = avoidedKeywords.filter((keyword) => searchable.includes(keyword));
  const mismatches: string[] = [];
  const reasons: string[] = [];
  let fit = profile ? 0.34 : 0;

  if (matchedAreas.length > 0) {
    fit += Math.min(0.32, matchedAreas.length * 0.16);
    reasons.push(`Objeto alinhado com área de atuação: ${matchedAreas.slice(0, 2).join(", ")}.`);
  }
  if (matchedKeywords.length > 0) {
    fit += Math.min(0.18, matchedKeywords.length * 0.06);
    reasons.push(`Palavras do perfil encontradas: ${matchedKeywords.slice(0, 4).join(", ")}.`);
  }
  if (avoidedMatches.length > 0) {
    fit -= 0.2;
    mismatches.push(`Objeto contém termos evitados: ${avoidedMatches.slice(0, 3).join(", ")}.`);
  }

  const band = valueBand(estimatedValue, profile?.averageTicketValue ?? null);
  if (band === "dentro_do_ticket") {
    fit += 0.14;
    reasons.push("Valor estimado dentro da faixa de ticket médio.");
  } else if (band === "acima_do_ticket") {
    fit -= profile?.operationalCapacity === "alta" ? 0.04 : 0.16;
    mismatches.push("Valor estimado acima do ticket médio configurado.");
  } else if (band === "abaixo_do_ticket") {
    fit -= 0.04;
    mismatches.push("Valor estimado abaixo do ticket médio; conferir custo de venda.");
  }

  if (profile?.operationalCapacity === "baixa" && input.complexity === "alta") {
    fit -= 0.22;
    mismatches.push("Complexidade alta para capacidade operacional baixa.");
  } else if (profile?.operationalCapacity === "alta" && input.complexity !== "baixa") {
    fit += 0.08;
    reasons.push("Capacidade operacional compatível com a complexidade estimada.");
  }

  const normalizedAgency = normalizeSearchText(agency ?? "");
  const agencyHistory = normalizedAgency
    ? history.filter((entry) => {
        const entryAgency = normalizeSearchText(entry.agency ?? "");
        return entryAgency && (entryAgency.includes(normalizedAgency) || normalizedAgency.includes(entryAgency));
      })
    : [];
  const similarHistory = history.filter((entry) => {
    const previous = normalizeSearchText(entry.objectSummary);
    return objectTokens.some((token) => previous.includes(token));
  });
  const agencyStats = winRate(agencyHistory);
  const similarStats = winRate(similarHistory);

  if (similarStats.winRate !== null && similarStats.winRate >= 0.55) {
    fit += 0.12;
    reasons.push("Histórico de bons resultados em objetos similares.");
  } else if (similarStats.winRate !== null && similarStats.winRate <= 0.2) {
    fit -= 0.1;
    mismatches.push("Histórico desfavorável em objetos similares.");
  }

  const competition = estimateFromHistory({
    baseCompetition: input.baseCompetition,
    agencyWinRate: agencyStats.winRate,
    similarWinRate: similarStats.winRate,
    valueBand: band,
    complexity: input.complexity,
    historyCount: history.length
  });
  const feedbackLearning = buildFeedbackLearning({
    feedbackHistory,
    objectTokens,
    agency
  });
  const score = clamp(fit + feedbackLearning.scoreDelta);
  const scoreDelta = Math.max(-0.24, Math.min(0.24, Number(((score - 0.5) * 0.32 + feedbackLearning.scoreDelta).toFixed(3))));

  return {
    fitScore: {
      score,
      tier: score >= 0.72 ? "alto" : score >= 0.46 ? "medio" : "baixo",
      matchedAreas,
      matchedKeywords,
      mismatches,
      reasons
    },
    profileUsed: Boolean(profile),
    historyUsed: history.length > 0,
    competitionSignals: {
      agencyHistory: {
        agency,
        ...agencyStats
      },
      similarObjectHistory: similarStats,
      valueBand: band,
      estimatedCompetition: competition.estimatedCompetition,
      confidence: competition.confidence,
      reasons: competition.reasons
    },
    decisionAdjustments: {
      scoreDelta,
      reasons: [...reasons, ...feedbackLearning.positiveSignals].slice(0, 5),
      risks: [...mismatches, ...feedbackLearning.negativeSignals].slice(0, 5)
    },
    feedbackLearning
  };
}
