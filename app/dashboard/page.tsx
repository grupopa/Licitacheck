import type { Route } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock3, Layers, ShieldAlert } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  MetricCard,
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { getAnalysisDetailPath } from "@/lib/analysis";
import { formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import {
  getDashboardSnapshot,
  listOpportunityAnalyses
} from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireCurrentUser();
  const [snapshot, opportunityAnalyses] = await Promise.all([
    getDashboardSnapshot(user.id).catch(() => null),
    listOpportunityAnalyses(user.id).catch(() => null)
  ]);

  if (!snapshot || !opportunityAnalyses) {
    return <DatabaseUnavailableState />;
  }

  const newOpportunities = opportunityAnalyses.slice(0, 7).length;
  const pendingAnalyses = snapshot.pendingReviews;
  const highRiskItems = opportunityAnalyses.filter((analysis) => analysis.overallRisk === "HIGH")
    .length;
  const approvedOpportunities = opportunityAnalyses.filter(
    (analysis) => analysis.opportunityAssessment?.executiveStatus === "PRIORIZAR"
  ).length;

  const actionQueue = opportunityAnalyses
    .filter(
      (analysis) =>
        analysis.status === "PENDING_REVIEW" ||
        analysis.overallRisk === "HIGH" ||
        analysis.opportunityAssessment?.executiveStatus == null
    )
    .slice(0, 8);

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Encontrar | Avaliar | Decidir | Agir"
        title="Painel operacional"
        description="Prioridades do dia, riscos relevantes e fila de acao para manter o fluxo de licitacoes sob controle."
        actions={
          <>
            <Button asChild variant="outline" className="border-[#E5E7EB]">
              <Link href="/radar">Abrir radar</Link>
            </Button>
            <Button asChild className="bg-[#22C55E] text-white hover:bg-[#16A34A]">
              <Link href="/analyses/new" className="gap-2">
                Criar analise
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </>
        }
      />

      {snapshot.totalAnalyses === 0 ? (
        <SectionCard
          title="Comece pela primeira analise"
          subtitle="Passo 1: abra um caso e envie edital/documentos. Em seguida, use o Radar para encontrar novas oportunidades."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild className="bg-[#22C55E] text-white hover:bg-[#16A34A]">
                <Link href="/analyses/new" className="gap-2">
                  Criar analise
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" className="border-[#E5E7EB]">
                <Link href="/radar">Abrir radar</Link>
              </Button>
            </div>
          }
        >
          <p className="text-sm text-[#475467]">
            Fluxo sugerido: criar analise, revisar checklist e decidir entrada na disputa.
          </p>
        </SectionCard>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Novas oportunidades"
          value={String(newOpportunities)}
          hint="Entrada nos ultimos 7 dias"
          tone="info"
        />
        <MetricCard
          label="Analises pendentes"
          value={String(pendingAnalyses)}
          hint="Itens aguardando revisao"
          tone={pendingAnalyses > 0 ? "warning" : "neutral"}
        />
        <MetricCard
          label="Risco alto"
          value={String(highRiskItems)}
          hint="Exigem prioridade de leitura"
          tone={highRiskItems > 0 ? "danger" : "neutral"}
        />
        <MetricCard
          label="Aprovadas"
          value={String(approvedOpportunities)}
          hint="Boas para entrar na disputa"
          tone={approvedOpportunities > 0 ? "success" : "neutral"}
        />
        <MetricCard
          label="Total de casos"
          value={String(snapshot.totalAnalyses)}
          hint="Concorrente + oportunidade"
          tone="neutral"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
        <SectionCard
          title="Fila de acao"
          subtitle="Itens que pedem decisao agora."
          actions={
            <Button asChild variant="outline" size="sm" className="border-[#E5E7EB]">
              <Link href="/opportunities">Ver pipeline</Link>
            </Button>
          }
        >
          {actionQueue.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="Sem pendencias criticas"
              description="Quando novos itens exigirem decisao, eles aparecerao aqui."
            />
          ) : (
            <div className="space-y-3">
              {actionQueue.map((analysis) => (
                <Link
                  key={analysis.id}
                  href={`/opportunities/${analysis.id}` as Route}
                  className="block rounded-lg border border-[#E5E7EB] bg-white px-4 py-4 transition-colors hover:bg-[#F8FAFC]"
                >
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-[#0B0F1A]">{analysis.caseName}</p>
                      <p className="mt-1 text-sm text-[#475467]">
                        {analysis.agency} | Edital {analysis.editalNumber}
                      </p>
                      <p className="mt-1 text-xs text-[#9CA3AF]">
                        Sessao {formatDateTime(analysis.sessionDate)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={analysis.status} />
                      <StatusBadge status={normalizeRiskStatus(analysis.overallRisk)} />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </SectionCard>

        <div className="space-y-4">
          <SectionCard title="Status operacional" subtitle="Resumo rapido do ambiente.">
            <div className="space-y-3">
              <StatusRow
                icon={Layers}
                label="Relatorios gerados"
                value={String(snapshot.reportsGenerated)}
              />
              <StatusRow
                icon={Clock3}
                label="Casos em andamento"
                value={String(
                  snapshot.recentAnalyses.filter((analysis) => analysis.status !== "COMPLETED")
                    .length
                )}
              />
              <StatusRow
                icon={ShieldAlert}
                label="Risco medio/alto"
                value={String(
                  snapshot.recentAnalyses.filter((analysis) => analysis.overallRisk !== "LOW")
                    .length
                )}
              />
            </div>
          </SectionCard>

          <SectionCard title="Atividade recente" subtitle="Ultimos casos movimentados.">
            {snapshot.recentAnalyses.length === 0 ? (
              <EmptyState
                icon={Clock3}
                title="Sem atividade recente"
                description="As analises recentes serao listadas assim que novos casos forem abertos."
              />
            ) : (
              <div className="space-y-2">
                {snapshot.recentAnalyses.map((analysis) => (
                  <Link
                    key={analysis.id}
                    href={getAnalysisDetailPath(analysis.kind, analysis.id) as Route}
                    className="block rounded-lg border border-[#E5E7EB] bg-white px-3 py-3 transition-colors hover:bg-[#F8FAFC]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B0F1A]">
                          {analysis.caseName}
                        </p>
                        <p className="mt-1 truncate text-xs text-[#475467]">{analysis.agency}</p>
                      </div>
                      <StatusBadge status={normalizeRiskStatus(analysis.overallRisk)} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </WorkspacePage>
  );
}

function StatusRow({
  icon: Icon,
  label,
  value
}: {
  icon: typeof Layers;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2.5">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-[#2563EB]" />
        <span className="text-sm text-[#475467]">{label}</span>
      </div>
      <span className="text-sm font-semibold text-[#0B0F1A]">{value}</span>
    </div>
  );
}

function normalizeRiskStatus(value: string) {
  if (value === "LOW") {
    return "LOW" as const;
  }

  if (value === "HIGH") {
    return "HIGH" as const;
  }

  return "MEDIUM" as const;
}
