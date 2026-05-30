import { z } from "zod";

export const finalDecisionV2Schema = z.object({
  decision: z.enum(["PARTICIPAR", "PARTICIPAR_COM_ATENCAO", "ANALISAR_MANUALMENTE", "NAO_PRIORIZAR", "NAO_PARTICIPAR"]),
  summary: z.string().min(1),
  favorPoints: z.array(z.string()),
  attentionPoints: z.array(z.string()),
  basicInfo: z.object({
    objeto: z.string().nullable(),
    orgao: z.string().nullable(),
    dataSessao: z.string().nullable(),
    valorEstimado: z.string().nullable()
  }),
  sourceVersion: z.literal("v2")
});

export type FinalDecisionV2 = z.infer<typeof finalDecisionV2Schema>;

type OpportunityDecisionAssessment = {
  executiveStatus?: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null;
  commercialRecommendation?: string | null;
  competitionSummary?: string | null;
  pricingPositioningSummary?: string | null;
  marketSourceSummary?: string | null;
  requiredDocumentHighlights?: unknown;
  strategyActions?: unknown;
  clarificationPoints?: unknown;
  impugnationPoints?: unknown;
  dealBreakerFlags?: unknown;
  goNoGoScore?: unknown;
  procurementObject?: string | null;
  estimatedTotalValueCents?: number | null;
};

function readStringItems(value: unknown) {
  return Array.isArray(value)
    ? value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean)
    : [];
}

function readFindingTitles(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (typeof item === "string") {
        return item.trim();
      }

      if (item && typeof item === "object" && "title" in item) {
        return String(item.title).trim();
      }

      return "";
    })
    .filter(Boolean);
}

function readDealBreakerReasons(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .map((item) => {
      if (!item || typeof item !== "object") {
        return null;
      }

      const record = item as Record<string, unknown>;
      const risk = String(record.risk ?? "").toUpperCase();

      if (risk !== "IMPEDITIVO") {
        return null;
      }

      const title = typeof record.title === "string" ? record.title.trim() : "";
      const reason = typeof record.reason === "string" ? record.reason.trim() : "";

      return reason || title || "Existe exigência potencialmente impeditiva na habilitação.";
    })
    .filter((item): item is string => Boolean(item));
}

function readGoNoGoTier(value: unknown) {
  if (!value || typeof value !== "object") {
    return null;
  }

  const tier = (value as Record<string, unknown>).tier;
  return typeof tier === "string" ? tier.toLowerCase() : null;
}

function isInternalDecisionMarker(value: string) {
  const normalized = value.trim().toLowerCase();
  return normalized.startsWith("analysis_stage:") || normalized.startsWith("source:");
}

const brlDecisionFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

function formatDecisionCents(value: number | null | undefined) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? brlDecisionFormatter.format(value / 100)
    : null;
}

export function executiveStatusToFinalDecision(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null | undefined
) {
  if (status === "PRIORIZAR") {
    return "PARTICIPAR";
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return "PARTICIPAR_COM_ATENCAO";
  }

  if (status === "NAO_PRIORIZAR") {
    return "NAO_PRIORIZAR";
  }

  return "NAO_PARTICIPAR";
}

export function buildCanonicalFinalDecisionFromAssessment(
  assessment: OpportunityDecisionAssessment | null | undefined,
  input?: {
    agency?: string | null;
    sessionDate?: string | null;
    estimatedTotalValueLabel?: string | null;
    additionalFavorPoints?: Array<string | null | undefined>;
    additionalAttentionPoints?: Array<string | null | undefined>;
  }
): FinalDecisionV2 {
  const baseDecision = assessment
    ? executiveStatusToFinalDecision(assessment.executiveStatus)
    : "NAO_PARTICIPAR";
  const dealBreakerReasons = readDealBreakerReasons(assessment?.dealBreakerFlags);
  const goNoGoTier = readGoNoGoTier(assessment?.goNoGoScore);
  const decision =
    dealBreakerReasons.length > 0
      ? "NAO_PARTICIPAR"
      : goNoGoTier === "baixo" && baseDecision === "PARTICIPAR"
        ? "NAO_PRIORIZAR"
        : baseDecision;

  const summaryByDecision: Record<string, string> = {
    PARTICIPAR: "Edital recomendado para participação, mantendo conferência dos pontos de atenção antes da proposta.",
    PARTICIPAR_COM_ATENCAO: "Edital com restrições que exigem validação antes de avançar. Recomenda-se conferir riscos e documentação.",
    ANALISAR_MANUALMENTE: "Dados insuficientes para recomendação automatizada. Revisão manual necessária antes da decisão.",
    NAO_PRIORIZAR: "Edital não priorizado pelas restrições e pelo balanço comercial atual.",
    NAO_PARTICIPAR: "Edital não recomendado para participação nas condições atuais."
  };
  const forcedSummary =
    dealBreakerReasons.length > 0
      ? "Não participar sem resolver a exigência impeditiva identificada na habilitação."
      : goNoGoTier === "baixo" && baseDecision === "PARTICIPAR"
        ? "Não priorizar: o score Go/No-Go está desfavorável apesar de sinais comerciais positivos."
        : null;

  return {
    decision,
    summary: forcedSummary ?? assessment?.commercialRecommendation ?? summaryByDecision[decision],
    favorPoints: uniqueDecisionItems(
      [
        assessment?.competitionSummary,
        assessment?.pricingPositioningSummary,
        assessment?.marketSourceSummary,
        ...(input?.additionalFavorPoints ?? [])
      ],
      6
    ),
    attentionPoints: uniqueDecisionItems(
      [
        ...dealBreakerReasons,
        goNoGoTier === "baixo" ? "Score Go/No-Go desfavorável para avanço automático." : null,
        ...(input?.additionalAttentionPoints ?? []),
        ...readStringItems(assessment?.requiredDocumentHighlights),
        ...readFindingTitles(assessment?.clarificationPoints),
        ...readFindingTitles(assessment?.impugnationPoints),
        ...readStringItems(assessment?.strategyActions).filter(
          (item) => !isInternalDecisionMarker(item)
        )
      ],
      8
    ),
    basicInfo: {
      objeto: assessment?.procurementObject ?? null,
      orgao: input?.agency ?? null,
      dataSessao: input?.sessionDate ?? null,
      valorEstimado:
        input?.estimatedTotalValueLabel ?? formatDecisionCents(assessment?.estimatedTotalValueCents)
    },
    sourceVersion: "v2"
  };
}

export function uniqueDecisionItems(items: Array<string | null | undefined>, maxItems: number) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const cleaned = item?.replace(/\s+/g, " ").trim();
    const key = cleaned?.toLowerCase();

    if (!cleaned || !key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(cleaned);

    if (result.length >= maxItems) {
      break;
    }
  }

  return result;
}

export function normalizeFinalDecisionV2(value: unknown): FinalDecisionV2 | null {
  const parsed = finalDecisionV2Schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
