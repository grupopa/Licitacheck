import { OPPORTUNITY_PIPELINE_COLUMNS, normalizeOpportunityPipelineStage } from "@/lib/opportunity-pipeline";
import { prisma } from "@/server/infra/database/db";
import { parseBidSimulationRounds } from "@/server/services/opportunity/opportunity-bid-service";

type LossReasonKey =
  | "HIGH_RISK"
  | "LOW_SCORE"
  | "DOCUMENT_RISK"
  | "PRICING_PRESSURE"
  | "LOW_FIT";

type LossReasonSummary = {
  key: LossReasonKey;
  label: string;
  count: number;
  sharePercent: number;
};

type StageLeakSummary = {
  id: "TRIAGEM" | "ANALISE" | "DESCARTE";
  label: string;
  count: number;
  sharePercent: number;
};

type StageDistributionSummary = {
  stage: (typeof OPPORTUNITY_PIPELINE_COLUMNS)[number]["id"];
  label: string;
  count: number;
  sharePercent: number;
};

export type OpportunityPerformanceSnapshot = {
  generatedAt: string;
  totalTracked: number;
  decidedTotal: number;
  approvedCount: number;
  discardedCount: number;
  winRatePercent: number;
  averageEstimatedMarginPercent: number | null;
  averageEstimatedWinRatePercent: number | null;
  simulationCoveragePercent: number;
  stageDistribution: StageDistributionSummary[];
  stageLeaks: StageLeakSummary[];
  topLossReasons: LossReasonSummary[];
  recommendations: string[];
};

const stageLabelMap = Object.fromEntries(
  OPPORTUNITY_PIPELINE_COLUMNS.map((column) => [column.id, column.label])
) as Record<(typeof OPPORTUNITY_PIPELINE_COLUMNS)[number]["id"], string>;

function percent(value: number, total: number) {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }

  return Number(((value / total) * 100).toFixed(1));
}

function readJsonStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.filter((item): item is string => typeof item === "string");
}

function normalizeText(value: string | null | undefined) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function resolveLossReason(input: {
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  executiveStatus: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null;
  commercialScore: number | null;
  pricingPositioningSummary: string | null;
  technicalQualificationNote: string | null;
  requiredDocumentHighlights: unknown;
}): LossReasonKey {
  if (input.overallRisk === "HIGH") {
    return "HIGH_RISK";
  }

  if (input.executiveStatus === "NAO_PRIORIZAR") {
    return "LOW_SCORE";
  }

  if (typeof input.commercialScore === "number" && input.commercialScore < 60) {
    return "LOW_SCORE";
  }

  const documentHighlights = readJsonStringArray(input.requiredDocumentHighlights);
  const qualificationText = normalizeText(input.technicalQualificationNote);
  if (
    documentHighlights.length >= 4 ||
    qualificationText.includes("inabilit") ||
    qualificationText.includes("document")
  ) {
    return "DOCUMENT_RISK";
  }

  const pricingText = normalizeText(input.pricingPositioningSummary);
  if (
    pricingText.includes("margem") ||
    pricingText.includes("preco") ||
    pricingText.includes("agressiv")
  ) {
    return "PRICING_PRESSURE";
  }

  return "LOW_FIT";
}

function average(values: number[]) {
  if (values.length === 0) {
    return null;
  }

  const total = values.reduce((acc, value) => acc + value, 0);
  return Number((total / values.length).toFixed(1));
}

function buildRecommendations(input: {
  winRatePercent: number;
  discardedCount: number;
  approvedCount: number;
  triageLeakCount: number;
  analysisLeakCount: number;
  totalTracked: number;
  topLossReasons: LossReasonSummary[];
  averageEstimatedMarginPercent: number | null;
  simulationCoveragePercent: number;
}) {
  const recommendations: string[] = [];

  if (input.discardedCount > input.approvedCount) {
    recommendations.push(
      "Refinar filtros de CNAE/regiao e palavras-chave no onboarding para reduzir descartes precoces."
    );
  }

  if (input.winRatePercent < 35 && input.totalTracked >= 6) {
    recommendations.push(
      "Revisar criterios de entrada no funil: priorize editais com score comercial >= 70 e risco nao alto."
    );
  }

  if (input.triageLeakCount > input.analysisLeakCount && input.triageLeakCount >= 4) {
    recommendations.push(
      "Acelerar triagem inicial com checklist fixo de aderencia para evitar acumulo nas primeiras etapas."
    );
  }

  if (
    input.topLossReasons[0]?.key === "HIGH_RISK" ||
    input.topLossReasons[0]?.key === "DOCUMENT_RISK"
  ) {
    recommendations.push(
      "Padronizar pacote documental por tipo de edital e validar pendencias antes da fase comercial."
    );
  }

  if (
    typeof input.averageEstimatedMarginPercent === "number" &&
    input.averageEstimatedMarginPercent < 6
  ) {
    recommendations.push(
      "Recalibrar piso/teto da estrategia de lance para proteger margem minima sem derrubar competitividade."
    );
  }

  if (input.simulationCoveragePercent < 45 && input.totalTracked >= 4) {
    recommendations.push(
      "Ativar simulacao automatica em mais licitacoes para melhorar previsibilidade de chance de ganho."
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      "Manter rotina semanal de revisao do funil e consolidar motivos de perda para ajuste continuo da estrategia."
    );
  }

  return recommendations.slice(0, 4);
}

export async function getOpportunityPerformanceSnapshot(
  userId: string
): Promise<OpportunityPerformanceSnapshot> {
  const opportunities = await prisma.analysis.findMany({
    where: {
      userId,
      kind: "OPPORTUNITY_SCOUT"
    },
    orderBy: { createdAt: "desc" },
    take: 500,
    select: {
      id: true,
      opportunityPipelineStage: true,
      overallRisk: true,
      opportunityAssessment: {
        select: {
          executiveStatus: true,
          commercialScore: true,
          pricingPositioningSummary: true,
          technicalQualificationNote: true,
          requiredDocumentHighlights: true
        }
      },
      bidProfile: {
        select: {
          simulationSnapshot: true
        }
      }
    }
  });

  const totalTracked = opportunities.length;
  const stageCounts = new Map<(typeof OPPORTUNITY_PIPELINE_COLUMNS)[number]["id"], number>(
    OPPORTUNITY_PIPELINE_COLUMNS.map((column) => [column.id, 0])
  );
  const lossReasonCounts = new Map<LossReasonKey, number>();
  const marginPercentValues: number[] = [];
  const winRateValues: number[] = [];
  let approvedCount = 0;
  let discardedCount = 0;
  let simulationCoverageCount = 0;

  for (const opportunity of opportunities) {
    const stage = normalizeOpportunityPipelineStage(opportunity.opportunityPipelineStage);
    stageCounts.set(stage, (stageCounts.get(stage) ?? 0) + 1);

    if (stage === "APROVADA") {
      approvedCount += 1;
    } else if (stage === "DESCARTADA") {
      discardedCount += 1;
      const reason = resolveLossReason({
        overallRisk: opportunity.overallRisk,
        executiveStatus: opportunity.opportunityAssessment?.executiveStatus ?? null,
        commercialScore: opportunity.opportunityAssessment?.commercialScore ?? null,
        pricingPositioningSummary: opportunity.opportunityAssessment?.pricingPositioningSummary ?? null,
        technicalQualificationNote: opportunity.opportunityAssessment?.technicalQualificationNote ?? null,
        requiredDocumentHighlights:
          opportunity.opportunityAssessment?.requiredDocumentHighlights ?? null
      });
      lossReasonCounts.set(reason, (lossReasonCounts.get(reason) ?? 0) + 1);
    }

    const rounds = parseBidSimulationRounds(opportunity.bidProfile?.simulationSnapshot ?? null);
    if (rounds.length > 0) {
      simulationCoverageCount += 1;
      const bestRound = [...rounds].sort((left, right) => {
        if (right.estimatedWinRate !== left.estimatedWinRate) {
          return right.estimatedWinRate - left.estimatedWinRate;
        }

        return left.round - right.round;
      })[0];

      winRateValues.push(bestRound.estimatedWinRate);
      if (bestRound.yourBidCents > 0) {
        marginPercentValues.push((bestRound.marginToFloorCents / bestRound.yourBidCents) * 100);
      }
    }
  }

  const decidedTotal = approvedCount + discardedCount;
  const winRatePercent = percent(approvedCount, decidedTotal);
  const simulationCoveragePercent = percent(simulationCoverageCount, totalTracked);
  const averageEstimatedMarginPercent = average(marginPercentValues);
  const averageEstimatedWinRatePercent = average(winRateValues);

  const stageDistribution = OPPORTUNITY_PIPELINE_COLUMNS.map((column) => {
    const count = stageCounts.get(column.id) ?? 0;
    return {
      stage: column.id,
      label: stageLabelMap[column.id],
      count,
      sharePercent: percent(count, totalTracked)
    } satisfies StageDistributionSummary;
  });

  const triageLeakCount =
    (stageCounts.get("NOVA_OPORTUNIDADE") ?? 0) + (stageCounts.get("EM_TRIAGEM") ?? 0);
  const analysisLeakCount = stageCounts.get("EM_ANALISE") ?? 0;
  const leakTotal = triageLeakCount + analysisLeakCount + discardedCount;
  const stageLeaks: StageLeakSummary[] = [
    {
      id: "TRIAGEM",
      label: "Perdidas em triagem",
      count: triageLeakCount,
      sharePercent: percent(triageLeakCount, leakTotal)
    },
    {
      id: "ANALISE",
      label: "Travadas em analise",
      count: analysisLeakCount,
      sharePercent: percent(analysisLeakCount, leakTotal)
    },
    {
      id: "DESCARTE",
      label: "Descartadas",
      count: discardedCount,
      sharePercent: percent(discardedCount, leakTotal)
    }
  ];
  stageLeaks.sort((left, right) => right.count - left.count);

  const lossReasonLabels: Record<LossReasonKey, string> = {
    HIGH_RISK: "Risco alto do edital",
    LOW_SCORE: "Baixa viabilidade comercial",
    DOCUMENT_RISK: "Pendencia documental",
    PRICING_PRESSURE: "Pressao de preco/margem",
    LOW_FIT: "Baixa aderencia ao perfil"
  };

  const topLossReasons = [...lossReasonCounts.entries()]
    .map(([key, count]) => ({
      key,
      label: lossReasonLabels[key],
      count,
      sharePercent: percent(count, discardedCount)
    }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 4);

  const recommendations = buildRecommendations({
    winRatePercent,
    discardedCount,
    approvedCount,
    triageLeakCount,
    analysisLeakCount,
    totalTracked,
    topLossReasons,
    averageEstimatedMarginPercent,
    simulationCoveragePercent
  });

  return {
    generatedAt: new Date().toISOString(),
    totalTracked,
    decidedTotal,
    approvedCount,
    discardedCount,
    winRatePercent,
    averageEstimatedMarginPercent,
    averageEstimatedWinRatePercent,
    simulationCoveragePercent,
    stageDistribution,
    stageLeaks,
    topLossReasons,
    recommendations
  };
}
