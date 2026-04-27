import { z } from "zod";

export const finalDecisionV2Schema = z.object({
  decision: z.enum(["PARTICIPAR", "ANALISAR", "DESCARTAR"]),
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
    return "ANALISAR";
  }

  return "DESCARTAR";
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
  const decision = assessment
    ? executiveStatusToFinalDecision(assessment.executiveStatus)
    : "ANALISAR";

  return {
    decision,
    summary:
      assessment?.commercialRecommendation ??
      (decision === "PARTICIPAR"
        ? "Edital recomendado para participação com base na leitura comercial atual."
        : decision === "ANALISAR"
          ? "Vale analisar antes de decidir. Confira os pontos pendentes no edital."
          : "Edital não recomendado para participação nas condições atuais."),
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
