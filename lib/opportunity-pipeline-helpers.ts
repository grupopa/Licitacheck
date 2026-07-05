import {
  resolveDecisionLabel,
  sanitizeOpportunityDisplayName
} from "@/lib/opportunity-display";
import type { ExecutiveStatusValue } from "@/lib/opportunity-display";
import {
  normalizeOpportunityPipelineStage,
  type OpportunityPipelineStage
} from "@/lib/opportunity-pipeline";
import type {
  HistoricalPriceResult,
  PriceIntelligenceResult
} from "@/server/services/radar/price-intelligence-service";
import type { AnalysisDetailView } from "@/types/view-models";

export type DecisionStageId =
  | "EM_ANALISE"
  | "VAMOS_PARTICIPAR"
  | "PROPOSTA_PENDENTE"
  | "PARTICIPANDO"
  | "MONITORAMENTO"
  | "PROPOSTA_ENVIADA"
  | "RESULTADO"
  | "ENTREGA"
  | "FINALIZADAS";

export type PipelineAlert = {
  id: string;
  title: string;
  detail: string;
  tone: "danger" | "warning" | "success" | "info";
};

export type PerformanceRow = {
  id: DecisionStageId;
  label: string;
  count: number;
  percentage: number;
  color: string;
};

export type CompetitorInsightItem = {
  id: string;
  name: string;
  cnpj: string | null;
  appearances: number;
  wins: number;
  winRate: number;
  recencyLabel: string;
  lastResultLabel: string;
  topAgency: string | null;
  lastSourceUrl: string | null;
  relevanceScore: number;
};

export type CompetitorInsightsSummary = {
  competitorsFound: number;
  totalRecordsWithSupplier: number;
  winnersMapped: number;
  items: CompetitorInsightItem[];
};

export type FeedbackResult = "GANHOU" | "PERDEU" | "SEM_RESULTADO" | "NAO_PARTICIPOU";

export type CardItem = {
  id: string;
  caseName: string;
  editalNumber: string;
  pncpControlNumber: string | null;
  agency: string;
  procurementObject: string | null;
  sessionDate: string;
  displaySessionDate: string;
  status: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  opportunityPipelineStage: string | null;
  hasPendingProposal?: boolean;
  hasActiveBidAutomation?: boolean;
  opportunityAssessment: {
    commercialScore: number | null;
    estimatedTotalValueCents: number | null;
    executiveStatus: ExecutiveStatusValue;
    submissionMethod: "ONLINE" | "EMAIL" | "IN_PERSON" | "UNKNOWN" | null;
    submissionUrl: string | null;
    submissionEmail: string | null;
    submissionInstructions: string | null;
  } | null;
  isProcessing?: boolean;
};

export type CardState = Omit<CardItem, "opportunityPipelineStage"> & {
  stage: OpportunityPipelineStage;
};

export const FEEDBACK_OPTIONS: Array<{
  result: FeedbackResult;
  label: string;
  description: string;
  accent: string;
  activeClass: string;
}> = [
  {
    result: "GANHOU",
    label: "Ganhamos",
    description: "Fomos declarados vencedores",
    accent: "border-emerald-400/30",
    activeClass: "border-emerald-400 bg-emerald-500/15 text-emerald-100"
  },
  {
    result: "PERDEU",
    label: "Perdemos",
    description: "Outro fornecedor venceu",
    accent: "border-rose-400/30",
    activeClass: "border-rose-400 bg-rose-500/15 text-rose-100"
  },
  {
    result: "SEM_RESULTADO",
    label: "Sem resultado",
    description: "Disputa encerrada sem decisão",
    accent: "border-amber-400/30",
    activeClass: "border-amber-400 bg-amber-500/15 text-amber-100"
  },
  {
    result: "NAO_PARTICIPOU",
    label: "Não participamos",
    description: "Optamos por não enviar proposta",
    accent: "border-slate-400/20",
    activeClass: "border-slate-400 bg-slate-500/15 text-slate-100"
  }
];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function mapInitialPipelineItems(initialItems: CardItem[]) {
  return initialItems.map((item) => ({
    ...item,
    stage: normalizeOpportunityPipelineStage(item.opportunityPipelineStage)
  }));
}

export function computeWinProbability(item: CardState) {
  const base =
    typeof item.opportunityAssessment?.commercialScore === "number"
      ? item.opportunityAssessment.commercialScore
      : item.isProcessing
        ? 38
        : 46;

  const executiveAdjustment =
    item.opportunityAssessment?.executiveStatus === "PRIORIZAR"
      ? 10
      : item.opportunityAssessment?.executiveStatus === "ENTRAR_COM_CAUTELA"
        ? 0
        : item.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
          ? -18
          : 0;

  const riskAdjustment =
    item.overallRisk === "LOW" ? 6 : item.overallRisk === "MEDIUM" ? -4 : -16;

  return clamp(Math.round(base + executiveAdjustment + riskAdjustment), 8, 97);
}

export function resolveUrgency(sessionDate: string) {
  const target = new Date(sessionDate);
  const diffMs = target.getTime() - Date.now();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));

  if (!Number.isFinite(diffHours)) {
    return { label: "Prazo indefinido", helper: "Sem data consolidada", tone: "warning" as const, pulse: false, score: 28 };
  }
  if (diffHours <= 24) {
    return { label: "Menos de 24h", helper: "Janela crítica para decidir", tone: "danger" as const, pulse: true, score: 100 };
  }
  if (diffHours <= 48) {
    return { label: "Menos de 48h", helper: "Entrar rápido ou descartar", tone: "warning" as const, pulse: false, score: 82 };
  }
  if (diffHours <= 120) {
    return { label: `${Math.ceil(diffHours / 24)} dias`, helper: "Prazo relevante", tone: "warning" as const, pulse: false, score: 56 };
  }
  return { label: `${Math.ceil(diffHours / 24)} dias`, helper: "Ainda há janela de preparação", tone: "success" as const, pulse: false, score: 22 };
}

export function computeOpportunityRank(item: CardState) {
  const value = item.opportunityAssessment?.estimatedTotalValueCents ?? 0;
  const valueScore = Math.min(40, Math.log10(Math.max(value / 100, 1)) * 8.5);
  const winProbability = computeWinProbability(item);
  const urgency = resolveUrgency(item.sessionDate).score;
  const decisionBonus =
    item.opportunityAssessment?.executiveStatus === "PRIORIZAR"
      ? 18
      : item.opportunityAssessment?.executiveStatus === "ENTRAR_COM_CAUTELA"
        ? 8
        : item.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
          ? -20
          : 0;
  const processingPenalty = item.isProcessing ? -8 : 0;

  return valueScore + winProbability * 0.42 + urgency * 0.28 + decisionBonus + processingPenalty;
}

export function resolveDecisionStage(item: CardState): DecisionStageId {
  // Primeiro verificar estágios finais
  if (item.stage === "PROPOSTA_ENVIADA") return "PROPOSTA_ENVIADA";
  if (item.stage === "RESULTADO_LICITACAO") return "RESULTADO";
  if (item.stage === "EM_ENTREGA" || item.stage === "CONTRATADA") return "ENTREGA";

  // Estágios finalizados
  if (
    item.stage === "HOMOLOGADA" ||
    item.stage === "FINALIZADA" ||
    item.stage === "GANHA" ||
    item.status === "COMPLETED"
  ) {
    return "FINALIZADAS";
  }
  if (item.stage === "PERDIDA" || item.stage === "FAILED") return "FINALIZADAS";

  // Estágios de acompanhamento
  if (item.stage === "ACOMPANHAMENTO") {
    return item.hasActiveBidAutomation ? "PARTICIPANDO" : "MONITORAMENTO";
  }

  // Estágios de decisão/pré-proposta
  if (
    item.stage === "APROVADA" ||
    item.opportunityAssessment?.executiveStatus === "PRIORIZAR"
  ) {
    return item.hasPendingProposal ? "PROPOSTA_PENDENTE" : "VAMOS_PARTICIPAR";
  }

  // Estágios de análise - inclui NOVA_OPORTUNIDADE e EM_TRIAGEM
  if (
    item.stage === "EM_ANALISE" ||
    item.stage === "NOVA_OPORTUNIDADE" ||
    item.stage === "EM_TRIAGEM" ||
    item.isProcessing ||
    item.overallRisk === "HIGH"
  ) {
    return "EM_ANALISE";
  }

  // Estágios descartados voltam para análise
  if (item.stage === "DESCARTADA") return "EM_ANALISE";

  // Padrão: análise
  return "EM_ANALISE";
}

export function resolveDecisionSnapshot(item: CardState) {
  const commercialScore = item.opportunityAssessment?.commercialScore ?? null;
  const executiveStatus = item.opportunityAssessment?.executiveStatus ?? null;
  const semantic = resolveDecisionLabel(commercialScore, executiveStatus);
  const confidence = computeWinProbability(item);

  if (executiveStatus === "PRIORIZAR" || confidence >= 70) {
    return { verdict: "PARTICIPAR" as const, confidence, reason: semantic.label ?? "Valor, aderência e competição sugerem entrada com prioridade operacional." };
  }
  if (executiveStatus === "NAO_PRIORIZAR" || confidence <= 34) {
    return { verdict: "NÃO_PARTICIPAR" as const, confidence, reason: semantic.label ?? "Oportunidade com aderência fraca, risco alto ou baixo retorno esperado." };
  }
  return { verdict: "REVISAR" as const, confidence, reason: semantic.label ?? "Vale aprofundar edital, exigências e precificação antes da decisão final." };
}

export function resolveFinancialLabel(valueCents: number | null, winProbability: number) {
  if (valueCents && valueCents >= 50000000 && winProbability >= 70) {
    return { label: "Alta aderência", className: "bg-emerald-950/50 text-green-300 dark:bg-emerald-900/50 dark:text-green-200" };
  }
  if ((valueCents && valueCents >= 10000000) || winProbability >= 48) {
    return { label: "Média", className: "bg-amber-950/50 text-amber-300 dark:bg-amber-900/50 dark:text-amber-200" };
  }
  return { label: "Baixa", className: "bg-red-950/50 text-rose-300 dark:bg-red-900/50 dark:text-rose-200" };
}

export function resolveComplexity(item: CardState) {
  const objectLength = item.procurementObject?.length ?? 0;
  const riskWeight = item.overallRisk === "HIGH" ? 2 : item.overallRisk === "MEDIUM" ? 1 : 0;
  const processingWeight = item.isProcessing ? 1 : 0;
  const textWeight = objectLength > 280 ? 2 : objectLength > 140 ? 1 : 0;
  const score = riskWeight + processingWeight + textWeight;

  if (score >= 3) return { label: "Difícil", tone: "danger" as const };
  if (score >= 1) return { label: "Médio", tone: "warning" as const };
  return { label: "Fácil", tone: "success" as const };
}

export function resolveRiskLabel(item: CardState) {
  if (item.overallRisk === "LOW") return "Sem risco relevante";
  if (item.overallRisk === "MEDIUM") return "Atenção";
  return "Restritivo";
}

export function buildCommandMetrics(items: CardState[]) {
  const totalValueCents = items.reduce((sum, item) => sum + (item.opportunityAssessment?.estimatedTotalValueCents ?? 0), 0);
  const recommendedCount = items.filter((item) => computeWinProbability(item) >= 70).length;
  const pendingDecisions = items.filter((item) => {
    const stage = resolveDecisionStage(item);
    return stage === "EM_ANALISE" || stage === "VAMOS_PARTICIPAR";
  }).length;
  const criticalAlerts = items.filter((item) => {
    const urgency = resolveUrgency(item.sessionDate);
    return item.overallRisk === "HIGH" || urgency.score >= 82;
  }).length;
  const successRate = items.length === 0 ? 0 : Math.round(items.reduce((sum, item) => sum + computeWinProbability(item), 0) / items.length);

  return { totalValueCents, recommendedCount, pendingDecisions, criticalAlerts, successRate };
}

export function buildPerformanceRows(items: CardState[], stages: Array<{ id: DecisionStageId; title: string }>): PerformanceRow[] {
  const total = Math.max(items.length, 1);
  return stages.map((stage) => {
    const count = items.filter((item) => resolveDecisionStage(item) === stage.id).length;
    const colorMap: Record<DecisionStageId, string> = {
      EM_ANALISE: "text-amber-500 dark:text-amber-400",
      VAMOS_PARTICIPAR: "text-emerald-400 dark:text-emerald-300",
      PROPOSTA_PENDENTE: "text-blue-400 dark:text-blue-300",
      PARTICIPANDO: "text-violet-400 dark:text-violet-300",
      MONITORAMENTO: "text-cyan-400 dark:text-cyan-300",
      PROPOSTA_ENVIADA: "text-blue-500 dark:text-blue-400",
      RESULTADO: "text-amber-500 dark:text-amber-400",
      ENTREGA: "text-orange-400 dark:text-orange-300",
      FINALIZADAS: "text-teal-400 dark:text-teal-300",
    };
    return { id: stage.id, label: stage.title, count, percentage: Math.round((count / total) * 100), color: colorMap[stage.id] };
  });
}

export function buildPerformanceGradient(rows: PerformanceRow[]) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (total === 0) return "conic-gradient(rgba(148,163,184,0.35) 0deg 360deg)";

  let current = 0;
  const segments = rows.filter((row) => row.count > 0).map((row) => {
    const size = (row.count / total) * 360;
    const start = current;
    const end = current + size;
    current = end;
    return `${row.color} ${start}deg ${end}deg`;
  });

  return `conic-gradient(${segments.join(", ")})`;
}

export function buildPipelineAlerts(items: CardState[]): PipelineAlert[] {
  const alerts: PipelineAlert[] = [];
  const usedIds = new Set<string>();

  const addAlert = (item: CardState | undefined, title: string, detail: string, tone: PipelineAlert["tone"]) => {
    if (!item || usedIds.has(item.id)) return;
    usedIds.add(item.id);
    alerts.push({ id: `${title}-${item.id}`, title, detail, tone });
  };

  const criticalDeadline = items.find((item) => resolveUrgency(item.sessionDate).score >= 82);
  if (criticalDeadline) {
    addAlert(criticalDeadline, "Prazo crítico", `${criticalDeadline.editalNumber || "Edital"} - ${resolveUrgency(criticalDeadline.sessionDate).helper}`, "danger");
  }
  addAlert(items.find((item) => item.overallRisk === "HIGH"), "Risco elevado", "Existe licitação pedindo revisão antes da decisão.", "danger");
  addAlert(items.find((item) => computeWinProbability(item) >= 70), "Boa licitação", "Há licitação com alta aderência para priorizar.", "success");

  if (alerts.length < 3 && items.length > 0) {
    addAlert(items[0], "Nova licitação", `${items.length} licitações em gestão.`, "info");
  }

  if (alerts.length === 0) {
    return [{ id: "empty-my-biddings", title: "Área pronta", detail: "Adicione licitações pelo Radar para começar a decidir.", tone: "info" }];
  }

  return alerts.slice(0, 3);
}

export function buildCompetitorInsights(records: HistoricalPriceResult[]): CompetitorInsightsSummary {
  const rows = records.filter((record) => Boolean((record.supplierName ?? "").trim()) || Boolean((record.supplierCnpj ?? "").trim()));

  const grouped = new Map<string, {
    key: string;
    name: string;
    cnpj: string | null;
    appearances: number;
    wins: number;
    lastDateMs: number | null;
    lastDateLabel: string;
    lastSourceUrl: string | null;
    agencyFrequency: Map<string, number>;
  }>();

  for (const record of rows) {
    const cnpj = normalizeCompetitorCnpj(record.supplierCnpj);
    const name = (record.supplierName ?? "").trim() || "Fornecedor não identificado";
    const key = cnpj ?? normalizeCompetitorName(name);
    if (!key) continue;

    const dateLabel = resolveRecordDateLabel(record);
    const dateMs = resolveRecordDateMs(record);
    const agency = (record.agencyName ?? "").trim();
    const existing = grouped.get(key);

    if (!existing) {
      const frequency = new Map<string, number>();
      if (agency) frequency.set(agency, 1);
      grouped.set(key, { key, name, cnpj, appearances: 1, wins: 1, lastDateMs: dateMs, lastDateLabel: dateLabel, lastSourceUrl: record.sourceUrl, agencyFrequency: frequency });
      continue;
    }

    existing.appearances += 1;
    existing.wins += 1;
    if (agency) existing.agencyFrequency.set(agency, (existing.agencyFrequency.get(agency) ?? 0) + 1);
    if (dateMs && (!existing.lastDateMs || dateMs > existing.lastDateMs)) {
      existing.lastDateMs = dateMs;
      existing.lastDateLabel = dateLabel;
      existing.lastSourceUrl = record.sourceUrl;
    }
  }

  const items: CompetitorInsightItem[] = Array.from(grouped.values())
    .map((entry) => {
      const topAgency = Array.from(entry.agencyFrequency.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const winRate = entry.appearances > 0 ? Math.round((entry.wins / entry.appearances) * 100) : 0;
      const recencyDays = entry.lastDateMs ? Math.max(0, Math.floor((Date.now() - entry.lastDateMs) / (1000 * 60 * 60 * 24))) : null;
      const recencyBonus = recencyDays == null ? 0 : recencyDays <= 30 ? 24 : recencyDays <= 90 ? 16 : recencyDays <= 180 ? 8 : 2;
      const relevanceScore = Math.round(entry.wins * 12 + entry.appearances * 6 + recencyBonus);

      return { id: entry.key, name: entry.name, cnpj: entry.cnpj, appearances: entry.appearances, wins: entry.wins, winRate, recencyLabel: recencyDays == null ? "Sem data" : recencyDays === 0 ? "Hoje" : `${recencyDays} dia(s)`, lastResultLabel: entry.lastDateLabel, topAgency, lastSourceUrl: entry.lastSourceUrl, relevanceScore };
    })
    .sort((a, b) => {
      if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
      if (b.wins !== a.wins) return b.wins - a.wins;
      return b.appearances - a.appearances;
    })
    .slice(0, 8);

  return { competitorsFound: grouped.size, totalRecordsWithSupplier: rows.length, winnersMapped: rows.length, items };
}

export function resolveTimeline(detail: AnalysisDetailView | null, selectedItem: CardState) {
  const structured = detail?.analysisSnapshots[0]?.aiInsight?.structuredAnalysis;
  const proposalEnd = structured?.prazos.data_fim_propostas ?? null;
  const session = structured?.prazos.data_sessao ?? proposalEnd ?? selectedItem.displaySessionDate;

  return [
    { label: "Início das propostas", value: structured?.prazos.data_inicio_propostas ?? "Não identificado" },
    { label: "Fim das propostas", value: structured?.prazos.data_fim_propostas ?? "Não identificado" },
    { label: "Sessão", value: session },
  ];
}

export function resolveUnusualRequirements(detail: AnalysisDetailView | null) {
  if (!detail) return [];
  return detail.extractedRequirements
    .filter((r) => r.category === "QUALIFICACAO_TECNICA" || r.requirementMatch?.status === "NON_COMPLIANT" || r.requirementMatch?.status === "MANUAL_REVIEW")
    .slice(0, 5);
}

export function resolveAttachments(detail: AnalysisDetailView | null) {
  if (!detail) return [];
  return detail.sourceReferences
    .map((source) => ({ label: source.fileName || source.label, url: source.documentUrl || source.url }))
    .filter((item, index, array) => item.url && array.findIndex((c) => c.url === item.url) === index)
    .slice(0, 6);
}

export function buildDefaultPreviewUrl(detail: AnalysisDetailView | null) {
  const first = resolveAttachments(detail)[0];
  return first?.url ?? null;
}

export function buildBoardCardTitle(item: Pick<CardItem, "caseName" | "editalNumber" | "procurementObject" | "agency">) {
  return sanitizeOpportunityDisplayName({ caseName: item.caseName, editalNumber: item.editalNumber, procurementObject: item.procurementObject, agency: item.agency, maxLength: 88 });
}

function resolveRecordDateMs(record: HistoricalPriceResult) {
  const dateValue = record.homologationDate ?? record.resultDate ?? record.publicationDate;
  if (!dateValue) return null;
  const parsed = new Date(dateValue).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveRecordDateLabel(record: HistoricalPriceResult) {
  const dateValue = record.homologationDate ?? record.resultDate ?? record.publicationDate;
  if (!dateValue) return "Data não informada";
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return "Data não informada";
  return parsed.toLocaleDateString("pt-BR");
}

function normalizeCompetitorCnpj(value: string | null | undefined) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length !== 14) return null;
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

function normalizeCompetitorName(value: string | null | undefined) {
  return String(value ?? "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 180);
}
