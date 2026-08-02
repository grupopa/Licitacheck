import type { OpportunityPipelineStage } from "@prisma/client";
import { unstable_cache } from "next/cache";

import { prisma } from "@/server/infra/database/db";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import { listOpportunityAgenda } from "@/server/services/agenda/opportunity-agenda-service";
import { getQualificationCenterSnapshot } from "@/server/services/compliance/qualification-center-service";

const SAO_PAULO_TIME_ZONE = "America/Sao_Paulo";

export type ExecutiveDashboardMetric = {
  key:
    | "newOpportunities"
    | "criticalDeadlines"
    | "sessionsToday"
    | "pendingProposals"
    | "monitoring"
    | "documentsExpiring";
  label: string;
  value: number;
  hint: string;
  tone: "info" | "warning" | "danger" | "success" | "neutral";
};

export type ExecutiveDashboardPriority = {
  id: string;
  title: string;
  agency: string;
  criticalAt: string;
  reason: string;
  recommendedAction: string;
  actionLabel: string;
  href: string;
  tone: "danger" | "warning" | "info" | "success";
};

export type ExecutiveDashboardRecommendedOpportunity = {
  id: string;
  title: string;
  agency: string;
  estimatedValue: number | null;
  openingAt: string | null;
  fitScore: number;
  riskLabel: string;
  href: string;
};

export type ExecutiveDashboardAgendaEvent = {
  id: string;
  title: string;
  agency: string;
  eventType: string;
  eventDate: string;
  status: string;
  href: string;
};

export type ExecutiveDashboardAlert = {
  id: string;
  title: string;
  detail: string;
  href: string;
  tone: "danger" | "warning" | "info" | "success";
};

export type ExecutiveDashboardSnapshot = {
  metrics: ExecutiveDashboardMetric[];
  priorities: ExecutiveDashboardPriority[];
  recommendedOpportunities: ExecutiveDashboardRecommendedOpportunity[];
  agendaToday: ExecutiveDashboardAgendaEvent[];
  alerts: ExecutiveDashboardAlert[];
};

async function computeExecutiveDashboardSnapshot(
  userId: string
): Promise<ExecutiveDashboardSnapshot> {
  const now = new Date();
  const todayStart = getSaoPauloDayStart(now);
  const tomorrowStart = addDays(todayStart, 1);
  const criticalWindowEnd = addDays(todayStart, 3);
  const analyses = await listOpportunityAnalyses(userId);
  const analyzedControls = analyses
    .map((analysis) => analysis.pncpControlNumber)
    .filter((value): value is string => Boolean(value));

  const [
    agendaResult,
    qualification,
    draftProposals,
    pendingProposalCount,
    activeMonitoringCount,
    unreadMonitoringEvents,
    recommendedRadarRows
  ] = await Promise.all([
    listOpportunityAgenda({
      userId,
      start: todayStart,
      end: tomorrowStart
    }).catch(() => ({ items: [] })),
    getQualificationCenterSnapshot({
      userId
    }).catch(() => null),
    prisma.proposal.findMany({
      where: {
        userId,
        status: "DRAFT"
      },
      orderBy: {
        updatedAt: "desc"
      },
      take: 5,
      include: {
        opportunity: {
          select: {
            id: true,
            caseName: true,
            agency: true,
            sessionDate: true
          }
        }
      }
    }),
    prisma.proposal.count({
      where: {
        userId,
        status: "DRAFT"
      }
    }),
    prisma.monitoringItem.count({
      where: {
        userId,
        status: "ACTIVE"
      }
    }).catch(() => 0),
    prisma.monitoringEvent.findMany({
      where: {
        userId,
        readAt: null
      },
      orderBy: {
        eventTimestamp: "desc"
      },
      take: 4,
      select: {
        id: true,
        title: true,
        message: true,
        sourceUrl: true,
        severity: true,
        eventTimestamp: true
      }
    }).catch(() => []),
    prisma.radarOpportunityIndex.findMany({
      where: {
        editalAvailable: true,
        source: "PNCP",
        ...(analyzedControls.length > 0
          ? {
              numeroControlePncp: {
                notIn: analyzedControls
              }
            }
          : {}),
        OR: [
          {
            dataEncerramentoProposta: {
              gte: now
            }
          },
          {
            dataEncerramentoProposta: null,
            dataAberturaProposta: {
              gte: now
            }
          }
        ]
      },
      orderBy: [
        {
          dataPublicacaoPncp: "desc"
        },
        {
          indexedAt: "desc"
        }
      ],
      take: 6,
      select: {
        numeroControlePncp: true,
        objetoCompra: true,
        queryTextNormalized: true,
        agency: true,
        modalidadeNome: true,
        valorTotalEstimado: true,
        dataAberturaProposta: true,
        dataEncerramentoProposta: true,
        dataPublicacaoPncp: true,
        editalAvailable: true,
        portalStatus: true,
        normalizedItemCount: true
      }
    }).catch(() => [])
  ]);

  const activeAnalyses = analyses.filter(
    (analysis) => analysis.opportunityPipelineStage !== "DESCARTADA"
  );
  const criticalAnalyses = activeAnalyses.filter((analysis) => {
    const sessionTime = analysis.sessionDate.getTime();
    return sessionTime >= todayStart.getTime() && sessionTime < criticalWindowEnd.getTime();
  });
  const newOpportunities = activeAnalyses.filter((analysis) =>
    ["NOVA_OPORTUNIDADE", "EM_TRIAGEM", null].includes(
      analysis.opportunityPipelineStage as OpportunityPipelineStage | null
    )
  );
  const sessionAnalysesToday = activeAnalyses.filter((analysis) =>
    isWithinWindow(analysis.sessionDate, todayStart, tomorrowStart)
  );
  const pipelineMonitoringCount = activeAnalyses.filter(
    (analysis) => analysis.opportunityPipelineStage === "ACOMPANHAMENTO"
  ).length;
  const qualificationCounters = qualification?.counters;
  const expiringDocuments =
    (qualificationCounters?.expired ?? 0) +
    (qualificationCounters?.expiringToday ?? 0) +
    (qualificationCounters?.expiringNext7Days ?? 0);

  const priorities = buildPriorities({
    now,
    criticalAnalyses,
    unanalyzedAnalyses: activeAnalyses.filter((analysis) => !analysis.opportunityAssessment),
    draftProposals,
    agendaItems: agendaResult.items,
    qualificationDocuments: qualification?.documents ?? []
  });
  const recommendedOpportunities = recommendedRadarRows.map((item) => ({
    id: item.numeroControlePncp,
    title: truncate(item.objetoCompra ?? item.queryTextNormalized ?? "Objeto não informado", 118),
    agency: item.agency ?? "Órgão não informado",
    estimatedValue:
      typeof item.valorTotalEstimado === "number" && Number.isFinite(item.valorTotalEstimado)
        ? item.valorTotalEstimado
        : null,
    openingAt: (item.dataAberturaProposta ?? item.dataEncerramentoProposta)?.toISOString() ?? null,
    fitScore: estimateRadarFitScore({
      estimatedValue: item.valorTotalEstimado,
      normalizedItemCount: item.normalizedItemCount,
      editalAvailable: item.editalAvailable,
      portalStatus: item.portalStatus
    }),
    riskLabel: estimateRadarRiskLabel(item.dataEncerramentoProposta ?? item.dataAberturaProposta, now),
    href: `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`
  }));

  return {
    metrics: [
      {
        key: "newOpportunities",
        label: "Novas oportunidades",
        value: newOpportunities.length,
        hint: "Entradas novas ou em triagem em Minhas Licitações.",
        tone: "info"
      },
      {
        key: "criticalDeadlines",
        label: "Prazos críticos",
        value: criticalAnalyses.length,
        hint: "Licitações com data-chave nas próximas 72h.",
        tone: criticalAnalyses.length > 0 ? "danger" : "success"
      },
      {
        key: "sessionsToday",
        label: "Sessões hoje",
        value: Math.max(agendaResult.items.length, sessionAnalysesToday.length),
        hint: "Eventos e sessões previstos para hoje.",
        tone: agendaResult.items.length > 0 ? "warning" : "neutral"
      },
      {
        key: "pendingProposals",
        label: "Propostas pendentes",
        value: pendingProposalCount,
        hint: "Rascunhos que ainda exigem revisão ou fechamento.",
        tone: pendingProposalCount > 0 ? "warning" : "success"
      },
      {
        key: "monitoring",
        label: "Em monitoramento",
        value: pipelineMonitoringCount + activeMonitoringCount,
        hint: "Oportunidades e portais acompanhados após a decisão.",
        tone: "info"
      },
      {
        key: "documentsExpiring",
        label: "Documentos vencendo",
        value: expiringDocuments,
        hint: "Certidões vencidas ou próximas do vencimento.",
        tone: expiringDocuments > 0 ? "danger" : "success"
      }
    ],
    priorities,
    recommendedOpportunities,
    agendaToday: agendaResult.items.slice(0, 6).map((item) => ({
      id: item.id,
      title: item.title,
      agency: item.agency ?? "Órgão não informado",
      eventType: resolveAgendaEventType(item.status, item.title),
      eventDate: item.eventDate,
      status: formatAgendaStatus(item.status),
      href: normalizeInternalHref(
        item.radarUrl,
        `/radar/detalhe?controle=${encodeURIComponent(item.opportunityId)}`
      )
    })),
    alerts: buildAlerts({
      criticalAnalyses,
      draftProposals,
      qualificationDocuments: qualification?.documents ?? [],
      unreadMonitoringEvents
    })
  };
}

export function getExecutiveDashboardSnapshot(
  userId: string
): Promise<ExecutiveDashboardSnapshot> {
  const cached = unstable_cache(
    () => computeExecutiveDashboardSnapshot(userId),
    [`executive-dashboard-${userId}`],
    { revalidate: 60 }
  );
  return cached();
}

function buildPriorities(input: {
  now: Date;
  criticalAnalyses: Awaited<ReturnType<typeof listOpportunityAnalyses>>;
  unanalyzedAnalyses: Awaited<ReturnType<typeof listOpportunityAnalyses>>;
  draftProposals: Array<{
    id: string;
    opportunityId: string;
    updatedAt: Date;
    opportunity: {
      id: string;
      caseName: string;
      agency: string;
      sessionDate: Date;
    };
  }>;
  agendaItems: Array<{
    id: string;
    title: string;
    agency: string | null;
    eventDate: string;
    status: string;
    radarUrl: string | null;
    opportunityId: string;
  }>;
  qualificationDocuments: Array<{
    id: string;
    originalName: string;
    status: string;
    expiryDate: string | null;
    daysUntilExpiry: number | null;
  }>;
}) {
  const deadlinePriorities = input.criticalAnalyses.slice(0, 4).map((analysis) => ({
    id: `deadline-${analysis.id}`,
    title: analysis.caseName,
    agency: analysis.agency ?? "Órgão não informado",
    criticalAt: analysis.sessionDate.toISOString(),
    reason: "Prazo crítico",
    recommendedAction: resolveDeadlineAction(analysis.opportunityPipelineStage),
    actionLabel: "Abrir",
    href: `/opportunities/${analysis.id}`,
    tone: "danger" as const
  }));
  const proposalPriorities = input.draftProposals.slice(0, 3).map((proposal) => ({
    id: `proposal-${proposal.id}`,
    title: proposal.opportunity.caseName,
    agency: proposal.opportunity.agency ?? "Órgão não informado",
    criticalAt: proposal.opportunity.sessionDate.toISOString(),
    reason: "Proposta pendente",
    recommendedAction: "Revisar itens, condições comerciais e documentos antes do envio.",
    actionLabel: "Gerar proposta",
    href: `/opportunities/${proposal.opportunityId}/proposal`,
    tone: "warning" as const
  }));
  const analysisPriorities = input.unanalyzedAnalyses.slice(0, 3).map((analysis) => ({
    id: `analysis-${analysis.id}`,
    title: analysis.caseName,
    agency: analysis.agency ?? "Órgão não informado",
    criticalAt: analysis.sessionDate.toISOString(),
    reason: "Edital ainda não analisado",
    recommendedAction: "Abrir a licitação e concluir a análise assistida pelo AI Lab.",
    actionLabel: "Analisar",
    href: `/opportunities/${analysis.id}`,
    tone: "info" as const
  }));
  const agendaPriorities = input.agendaItems.slice(0, 3).map((item) => ({
    id: `agenda-${item.id}`,
    title: item.title,
    agency: item.agency ?? "Órgão não informado",
    criticalAt: item.eventDate,
    reason: resolveAgendaEventType(item.status, item.title),
    recommendedAction: "Conferir o prazo, abrir a licitação e registrar a próxima ação.",
    actionLabel: "Ver agenda",
    href: normalizeInternalHref(
      item.radarUrl,
      `/radar/detalhe?controle=${encodeURIComponent(item.opportunityId)}`
    ),
    tone: "warning" as const
  }));
  const documentPriorities = input.qualificationDocuments
    .filter((document) => document.status === "VENCIDO" || (document.daysUntilExpiry ?? 999) <= 7)
    .slice(0, 3)
    .map((document) => ({
      id: `document-${document.id}`,
      title: document.originalName,
      agency: "Habilitação",
      criticalAt: document.expiryDate ?? input.now.toISOString(),
      reason: document.status === "VENCIDO" ? "Documento vencido" : "Documento próximo do vencimento",
      recommendedAction: "Atualizar a certidão para evitar bloqueio na habilitação.",
      actionLabel: "Validar habilitação",
      href: "/ferramentas/habilitacao",
      tone: "danger" as const
    }));

  return [
    ...deadlinePriorities,
    ...proposalPriorities,
    ...agendaPriorities,
    ...analysisPriorities,
    ...documentPriorities
  ]
    .sort((left, right) => new Date(left.criticalAt).getTime() - new Date(right.criticalAt).getTime())
    .slice(0, 8);
}

function buildAlerts(input: {
  criticalAnalyses: Awaited<ReturnType<typeof listOpportunityAnalyses>>;
  draftProposals: Array<{
    id: string;
    opportunityId: string;
    opportunity: {
      caseName: string;
    };
  }>;
  qualificationDocuments: Array<{
    id: string;
    originalName: string;
    status: string;
    daysUntilExpiry: number | null;
  }>;
  unreadMonitoringEvents: Array<{
    id: string;
    title: string | null;
    message: string;
    sourceUrl: string | null;
    severity: string;
  }>;
}) {
  const alerts: ExecutiveDashboardAlert[] = [];

  for (const analysis of input.criticalAnalyses.slice(0, 2)) {
    alerts.push({
      id: `critical-${analysis.id}`,
      title: "Prazo crítico",
      detail: analysis.caseName,
      href: `/opportunities/${analysis.id}`,
      tone: "danger"
    });
  }

  for (const proposal of input.draftProposals.slice(0, 2)) {
    alerts.push({
      id: `proposal-${proposal.id}`,
      title: "Proposta pendente",
      detail: proposal.opportunity.caseName,
      href: `/opportunities/${proposal.opportunityId}/proposal`,
      tone: "warning"
    });
  }

  for (const document of input.qualificationDocuments
    .filter((item) => item.status === "VENCIDO" || (item.daysUntilExpiry ?? 999) <= 7)
    .slice(0, 2)) {
    alerts.push({
      id: `document-${document.id}`,
      title: document.status === "VENCIDO" ? "Certidão vencida" : "Certidão vencendo",
      detail: document.originalName,
      href: "/ferramentas/habilitacao",
      tone: "danger"
    });
  }

  for (const event of input.unreadMonitoringEvents.slice(0, 3)) {
    alerts.push({
      id: `monitoring-${event.id}`,
      title: event.title ?? "Atualização em monitoramento",
      detail: truncate(event.message, 96),
      href: normalizeInternalHref(event.sourceUrl, "/monitoring"),
      tone: event.severity === "CRITICAL" || event.severity === "HIGH" ? "danger" : "info"
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      id: "clear-day",
      title: "Rotina sob controle",
      detail: "Nenhum alerta crítico localizado para hoje.",
      href: "/dashboard",
      tone: "success"
    });
  }

  return alerts.slice(0, 8);
}

function resolveDeadlineAction(stage: OpportunityPipelineStage | null) {
  if (stage === "APROVADA") {
    return "Gerar proposta e conferir a documentação antes do envio.";
  }

  if (stage === "ACOMPANHAMENTO") {
    return "Abrir o monitoramento e registrar a próxima ação da sessão.";
  }

  return "Concluir a análise, decidir participação e adicionar lembrete na agenda.";
}

function estimateRadarFitScore(input: {
  estimatedValue: number | null;
  normalizedItemCount: number;
  editalAvailable: boolean;
  portalStatus: string;
}) {
  let score = 68;

  if (input.editalAvailable) score += 8;
  if ((input.estimatedValue ?? 0) > 0) score += 8;
  if (input.normalizedItemCount > 0) score += 6;
  if (input.portalStatus === "ENRICHED") score += 6;

  return Math.min(94, score);
}

function estimateRadarRiskLabel(date: Date | null, now: Date) {
  if (!date) {
    return "Risco a revisar";
  }

  const days = Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  if (days <= 2) {
    return "Prazo crítico";
  }

  if (days <= 7) {
    return "Atenção";
  }

  return "Baixo risco inicial";
}

function resolveAgendaEventType(status: string, title: string) {
  const normalizedTitle = title.toLowerCase();

  if (status === "PROPOSAL" || normalizedTitle.includes("proposta")) {
    return "Prazo final de proposta";
  }

  if (status === "WAITING_SESSION" || normalizedTitle.includes("sess")) {
    return "Sessão pública";
  }

  if (normalizedTitle.includes("impugna")) {
    return "Prazo de impugnação";
  }

  if (normalizedTitle.includes("esclare")) {
    return "Prazo de esclarecimento";
  }

  if (normalizedTitle.includes("recurso")) {
    return "Prazo de recurso";
  }

  if (normalizedTitle.includes("document")) {
    return "Envio de documentos";
  }

  return "Prazo operacional";
}

function formatAgendaStatus(status: string) {
  const labels: Record<string, string> = {
    PLANNED: "Planejado",
    IN_PROGRESS: "Em andamento",
    ANALYZING: "Em análise",
    PROPOSAL: "Proposta",
    WAITING_SESSION: "Sessão",
    DONE: "Concluído",
    DISMISSED: "Descartado",
    POSTPONED: "Adiado",
    SUSPENDED: "Suspenso"
  };

  return labels[status] ?? status;
}

function normalizeInternalHref(value: string | null | undefined, fallback: string) {
  if (!value) {
    return fallback;
  }

  if (value.startsWith("/")) {
    return value;
  }

  try {
    const url = new URL(value);
    return `${url.pathname}${url.search}`;
  } catch {
    return fallback;
  }
}

function getSaoPauloDayStart(date: Date) {
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);

  return new Date(`${key}T03:00:00.000Z`);
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function isWithinWindow(date: Date, start: Date, end: Date) {
  const time = date.getTime();
  return time >= start.getTime() && time < end.getTime();
}

function truncate(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength - 1)}...`;
}
