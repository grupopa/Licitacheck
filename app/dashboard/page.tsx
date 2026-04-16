import type { Route } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle
} from "lucide-react";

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
import {
  canAccessWorkspaceModule
} from "@/lib/tool-suite-access";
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
  const canAccessCompetitor = canAccessWorkspaceModule(
    user.subscription.plan.key,
    "COMPETITOR_ANALYSIS"
  );

  if (!snapshot || !opportunityAnalyses) {
    return <DatabaseUnavailableState />;
  }

  const pendingAnalyses = snapshot.pendingReviews;
  const highRiskItems = opportunityAnalyses.filter((a) => a.overallRisk === "HIGH").length;
  const primaryActionHref = (canAccessCompetitor ? "/analyses/new" : "/opportunities/new") as Route;
  const primaryActionLabel = canAccessCompetitor ? "Nova análise" : "Nova licitacao";

  const actionQueue = opportunityAnalyses
    .filter(
      (a) =>
        a.status === "PENDING_REVIEW" ||
        a.overallRisk === "HIGH" ||
        a.opportunityAssessment?.executiveStatus == null
    )
    .slice(0, 6);

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Decisão operacional"
        title="O que exige atenção agora"
        description="Painel reduzido para priorizar o que entrar, o que revisar e o que precisa de decisão agora."
        actions={
          <Button asChild className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
            <Link href={primaryActionHref} className="gap-2">
              {primaryActionLabel}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard
          label="Decisoes pendentes"
          value={String(pendingAnalyses)}
          hint="Itens aguardando decisão"
          tone={pendingAnalyses > 0 ? "warning" : "neutral"}
        />
        <MetricCard
          label="Risco elevado"
          value={String(highRiskItems)}
          hint="Evitar ou revisar antes"
          tone={highRiskItems > 0 ? "danger" : "neutral"}
        />
        <MetricCard
          label="Total analisado"
          value={String(snapshot.totalAnalyses)}
          hint="Base consolidada para a fila de decisão"
          tone="info"
        />
      </div>

      <SectionCard
        title="Fila de decisão"
        subtitle="O que você precisa decidir agora."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/opportunities">Ver pipeline</Link>
          </Button>
        }
      >
        {actionQueue.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="Tudo sob controle"
            description="Nenhuma decisão urgente no momento."
          />
        ) : (
          <div className="space-y-3">
            {actionQueue.map((analysis) => (
              <Link
                key={analysis.id}
                href={`/opportunities/${analysis.id}` as Route}
                className="block rounded-xl border border-[#E5E7EB] bg-white p-4 hover:bg-[#F8FAFC] dark:border-[#1E2A44] dark:bg-[#0F172A] dark:hover:bg-[#111C31]"
              >
                <div className="flex justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">{analysis.caseName}</p>

                    <p className="text-sm text-[#475467] dark:text-[#94A3B8]">{analysis.agency}</p>

                    <p className="text-xs text-[#9CA3AF] dark:text-[#94A3B8]">
                      Sessão {formatDateTime(analysis.sessionDate)}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <StatusBadge status={analysis.status} />
                    <StatusBadge status={normalizeRiskStatus(analysis.overallRisk)} />
                  </div>
                </div>

                {analysis.overallRisk === "HIGH" ? (
                  <div className="mt-3 flex items-center gap-2 text-xs text-[#DC2626]">
                    <AlertTriangle className="h-4 w-4" />
                    Alto risco identificado
                  </div>
                ) : null}
              </Link>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Retomar rapido"
        subtitle="Casos recentes ou fluxo recomendado para continuar sem perder tempo."
      >
        {snapshot.recentAnalyses.length === 0 ? (
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
            <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
              <p className="text-sm font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
                Comece pelo radar e leve para o pipeline apenas o que merece decisao.
              </p>
              <p className="mt-2 text-sm text-[#475467] dark:text-[#94A3B8]">
                Assim que novos casos forem trabalhados, eles aparecerao aqui para retomada rapida.
              </p>
            </div>
            <div className="flex items-center">
              <Button asChild variant="outline" className="border-[#E5E7EB]">
                <Link href="/radar">Abrir radar</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {snapshot.recentAnalyses.slice(0, 4).map((analysis) => (
              <Link
                key={analysis.id}
                href={getAnalysisDetailPath(analysis.kind, analysis.id) as Route}
                className="block rounded-lg border p-3 hover:bg-[#F8FAFC] dark:border-[#1E2A44] dark:hover:bg-[#111C31]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
                      {analysis.caseName}
                    </p>
                    <p className="text-xs text-[#475467] dark:text-[#94A3B8]">{analysis.agency}</p>
                  </div>
                  <p className="text-xs text-[#98A2B3] dark:text-[#94A3B8]">
                    {formatDateTime(analysis.sessionDate)}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </SectionCard>
    </WorkspacePage>
  );
}

function normalizeRiskStatus(value: string) {
  if (value === "LOW") return "LOW";
  if (value === "HIGH") return "HIGH";
  return "MEDIUM";
}
