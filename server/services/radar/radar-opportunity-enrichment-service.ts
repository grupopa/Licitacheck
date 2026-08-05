import { normalizeSearchText } from "@/lib/text";

export type RadarOpportunityEnrichmentInput = {
  agency: string;
  modality: string | null;
  uf: string | null;
  city: string | null;
  estimatedValue: number | null;
  openingAt: string | null;
  closingAt: string | null;
  status: string | null;
  decisionAction?: "PRIORIZAR" | "ANALISAR" | "MONITORAR" | "SEM_PERFIL" | null;
  decisionConfidence?: number | null;
  decisionReasons?: string[] | null;
  aiRelevanceScore?: number | null;
  aiRelevanceJustification?: string | null;
  profileFitScore?: number | null;
};

export type RadarOpportunityEnrichmentOutput = {
  normalizedAgencyName: string;
  normalizedModality: string | null;
  sourceTag: string;
  tags: string[];
  estimatedRelevance: number | null;
  internalStatus: "PRIORIZAR" | "ANALISAR" | "MONITORAR" | "SEM_PERFIL";
  confidenceScore: number | null;
  aiSummaryCache: string | null;
};

function normalizeScore(value: number | null | undefined) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return null;
  }

  return Math.max(0, Math.min(100, Math.round(value)));
}

function resolveEstimatedRelevance(input: RadarOpportunityEnrichmentInput) {
  // decisionConfidence chega em escala 0-100 do caller (route.ts)
  if (typeof input.decisionConfidence === "number" && Number.isFinite(input.decisionConfidence)) {
    return Math.round(Math.max(0, Math.min(100, input.decisionConfidence)));
  }

  // aiRelevanceScore chega em escala 0-10
  if (typeof input.aiRelevanceScore === "number" && Number.isFinite(input.aiRelevanceScore)) {
    return Math.round(Math.max(0, Math.min(10, input.aiRelevanceScore)) * 10);
  }

  return normalizeScore(input.profileFitScore);
}

function resolveInternalStatus(input: RadarOpportunityEnrichmentInput, relevance: number | null) {
  if (input.decisionAction) {
    return input.decisionAction;
  }

  if (relevance == null) {
    return "MONITORAR";
  }

  if (relevance >= 75) {
    return "PRIORIZAR";
  }

  if (relevance >= 45) {
    return "ANALISAR";
  }

  return "MONITORAR";
}

function resolveSourceTag(input: RadarOpportunityEnrichmentInput) {
  if (input.status && /revogad|anulad|cancelad|encerrad/i.test(input.status)) {
    return "PNCP-HISTORICO";
  }

  if (input.openingAt || input.closingAt) {
    return "PNCP-ATIVO";
  }

  return "PNCP";
}

function resolveTags(input: RadarOpportunityEnrichmentInput) {
  const tags = new Set<string>();

  if (input.modality) {
    tags.add(input.modality);
  }

  if (input.uf) {
    tags.add(`UF ${input.uf}`);
  }

  if (input.city) {
    tags.add(input.city);
  }

  if (typeof input.estimatedValue === "number" && input.estimatedValue >= 1_000_000) {
    tags.add("alto_valor");
  }

  if (input.status) {
    tags.add(input.status);
  }

  return [...tags].slice(0, 5);
}

export function enrichRadarOpportunity(input: RadarOpportunityEnrichmentInput): RadarOpportunityEnrichmentOutput {
  const estimatedRelevance = resolveEstimatedRelevance(input);
  const confidenceScore = normalizeScore(
    typeof input.decisionConfidence === "number"
      ? input.decisionConfidence  // já em 0-100
      : typeof input.aiRelevanceScore === "number"
        ? input.aiRelevanceScore * 10  // 0-10 → 0-100
        : null
  );
  const aiSummaryCache =
    input.aiRelevanceJustification?.trim() ||
    input.decisionReasons?.find((item) => item.trim().length > 0) ||
    null;

  return {
    normalizedAgencyName: normalizeSearchText(input.agency),
    normalizedModality: input.modality ? normalizeSearchText(input.modality) : null,
    sourceTag: resolveSourceTag(input),
    tags: resolveTags(input),
    estimatedRelevance,
    internalStatus: resolveInternalStatus(input, estimatedRelevance),
    confidenceScore,
    aiSummaryCache
  };
}
