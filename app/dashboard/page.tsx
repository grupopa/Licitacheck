import type { Route } from "next";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Layers,
  ShieldAlert,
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

  const canAccessCompetitor = user.subscription.plan.key !== "FREE_TRIAL";
  const newOpportunities = opportunityAnalyses.slice(0, 7).length;
  const pendingAnalyses = snapshot.pendingReviews;
  const highRiskItems = opportunityAnalyses.filter((a) => a.overallRisk === "HIGH").length;
  const approved = opportunityAnalyses.filter(
    (a) => a.opportunityAssessment?.executiveStatus === "PRIORIZAR"
  ).length;

  const actionQueue = opportunityAnalyses
    .filter(
      (a) =>
        a.status === "PENDING_REVIEW" ||
        a.overallRisk === "HIGH" ||
        a.opportunityAssessment?.executiveStatus == null
    )
    .slice(0, 8);

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Decisão operacional"
        title="O que exige atenção agora"
        description="Priorize onde entrar, onde evitar e o que precisa ser resolvido antes da disputa."
        actions={
          <>
            <Button asChild variant="outline" className="border-[#E5E7EB]">
              <Link href="/radar">Abrir radar</Link>
            </Button>
            <Button asChild className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
              <Link href={canAccessCompetitor ? "/analyses/new" : "/opportunities/new"} className="gap-2">
                {canAccessCompetitor ? "Nova análise" : "Nova oportunidade"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </>
        }
      />

      {/* KPIs MAIS DECISIVOS */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <MetricCard
          label="Oportunidades recentes"
          value={String(newOpportunities)}
          hint="Entradas recentes no radar"
          tone="info"
        />
        <MetricCard
          label="Ação necessária"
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
          label="Boas oportunidades"
          value={String(approved)}
          hint="Candidatas para entrar"
          tone={approved > 0 ? "success" : "neutral"}
        />
        <MetricCard
          label="Total analisado"
          value={String(snapshot.totalAnalyses)}
          hint="Base de decisão"
          tone="neutral"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.3fr_0.7fr]">
        {/* FILA DE DECISÃO */}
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
                  className="block rounded-xl border border-[#E5E7EB] bg-white p-4 hover:bg-[#F8FAFC]"
                >
                  <div className="flex justify-between gap-3">
                    <div>
                      <p className="font-semibold text-[#0B0F1A]">
                        {analysis.caseName}
                      </p>

                      <p className="text-sm text-[#475467]">
                        {analysis.agency}
                      </p>

                      <p className="text-xs text-[#9CA3AF]">
                        Sessão {formatDateTime(analysis.sessionDate)}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      <StatusBadge status={analysis.status} />
                      <StatusBadge status={normalizeRiskStatus(analysis.overallRisk)} />
                    </div>
                  </div>

                  {analysis.overallRisk === "HIGH" && (
                    <div className="mt-3 flex items-center gap-2 text-xs text-[#DC2626]">
                      <AlertTriangle className="h-4 w-4" />
                      Alto risco identificado
                    </div>
                  )}
                </Link>
              ))}
            </div>
          )}
        </SectionCard>

        {/* LADO DIREITO */}
        <div className="space-y-4">
          <SectionCard title="Resumo rápido">
            <div className="space-y-3">
              <StatusRow icon={Layers} label="Relatórios" value={String(snapshot.reportsGenerated)} />
              <StatusRow
                icon={Clock3}
                label="Em andamento"
                value={String(
                  snapshot.recentAnalyses.filter((a) => a.status !== "COMPLETED").length
                )}
              />
              <StatusRow
                icon={ShieldAlert}
                label="Com risco"
                value={String(
                  snapshot.recentAnalyses.filter((a) => a.overallRisk !== "LOW").length
                )}
              />
            </div>
          </SectionCard>

          <SectionCard title="Última atividade">
            {snapshot.recentAnalyses.length === 0 ? (
              <EmptyState
                icon={Clock3}
                title="Sem atividade recente"
                description="Novos casos aparecerão aqui."
              />
            ) : (
              <div className="space-y-2">
                {snapshot.recentAnalyses.map((analysis) => (
                  <Link
                    key={analysis.id}
                    href={getAnalysisDetailPath(analysis.kind, analysis.id) as Route}
                    className="block rounded-lg border p-3 hover:bg-[#F8FAFC]"
                  >
                    <p className="text-sm font-semibold">{analysis.caseName}</p>
                    <p className="text-xs text-[#475467]">{analysis.agency}</p>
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

function StatusRow({ icon: Icon, label, value }: any) {
  return (
    <div className="flex items-center justify-between rounded-lg border bg-[#F8FAFC] px-3 py-2">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-[#2563EB]" />
        <span className="text-sm text-[#475467]">{label}</span>
      </div>
      <span className="text-sm font-semibold text-[#0B0F1A]">{value}</span>
    </div>
  );
}

function normalizeRiskStatus(value: string) {
  if (value === "LOW") return "LOW";
  if (value === "HIGH") return "HIGH";
  return "MEDIUM";
}
