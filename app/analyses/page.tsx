import type { Route } from "next";
import Link from "next/link";
import { ArrowRight, Lock, Search, ShieldAlert, ShieldCheck } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import {
  MetricCard,
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { formatCompanyIdentifier, formatOfficialSessionDateTime } from "@/lib/format";
import { sanitizeOpportunityDisplayName } from "@/lib/opportunity-display";
import { getWorkspaceModuleRequirement } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";
import { listCompetitorAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function AnalysesPage() {
  const user = await requireCurrentUser();
  const competitorRequirement = getWorkspaceModuleRequirement(
    user.subscription.plan.key,
    "COMPETITOR_ANALYSIS"
  );
  const canAccessCompetitor = competitorRequirement.allowed;
  const analyses = canAccessCompetitor
    ? await listCompetitorAnalyses(user.id).catch(() => undefined)
    : undefined;

  if (canAccessCompetitor && analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!canAccessCompetitor) {
    return (
      <WorkspacePage>
        <WorkspaceHeader
          eyebrow="Avaliar"
          title="Análises de concorrentes"
          description="Módulo avançado para auditoria por CNPJ com evidências documentais e leitura de risco."
          actions={
            <Button asChild>
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Módulo bloqueado no plano atual"
          subtitle={`Disponível a partir do plano ${competitorRequirement.requiredPlanLabel}.`}
        >
          <div className="subtle-card border-dashed px-5 py-5">
            <div className="flex items-start gap-3">
              <span className="icon-tile border-border/80 bg-background text-muted-foreground">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Auditoria de concorrente indisponível no plano atual
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Faça upgrade para liberar análise por CNPJ, trilha documental e sinais de risco
                  de concorrentes.
                </p>
                <Button asChild size="sm" className="mt-3">
                  <Link href="/pricing">Ir para planos</Link>
                </Button>
              </div>
            </div>
          </div>
        </SectionCard>
      </WorkspacePage>
    );
  }

  const analysesList = analyses?.items ?? [];
  const total = analyses?.total ?? 0;
  const highRisk = analyses?.highRiskCount ?? 0;
  const withConsolidation = analysesList.filter((analysis) => analysis.analysisSnapshots.length > 0).length;
  const pending = analyses?.pendingCount ?? 0;

  return (
    <WorkspacePage>
      <Breadcrumb items={[{ label: "Análises de concorrentes", href: "/analyses" }]} className="mb-3" />
      <WorkspaceHeader
        eyebrow="Avaliar"
        title="Análises de concorrentes"
        description="Auditoria por CNPJ com evidências documentais, sinais de risco e recomendação operacional."
        actions={
          <Button asChild>
            <Link href={canAccessCompetitor ? "/analyses/new" : "/opportunities/new"} className="gap-2">
              {canAccessCompetitor ? "Novo concorrente" : "Nova licitação"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Casos ativos" value={String(total)} hint="Auditorias cadastradas" />
        <MetricCard
          label="Risco alto"
          value={String(highRisk)}
          hint="Demandam validação imediata"
          tone={highRisk > 0 ? "danger" : "neutral"}
        />
        <MetricCard
          label="Pendentes"
          value={String(pending)}
          hint="Esperando revisão"
          tone={pending > 0 ? "warning" : "neutral"}
        />
        <MetricCard
          label="Consolidadas"
          value={String(withConsolidation)}
          hint="Prontas para decisão executiva"
          tone={withConsolidation > 0 ? "success" : "neutral"}
        />
      </div>

      <SectionCard
        title="Fila de auditoria"
        subtitle="Estrutura orientada a risco para leitura de concorrentes."
      >
        {analysesList.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nenhuma análise de concorrente encontrada"
            description="Abra um novo caso para iniciar auditoria de CNPJ com evidências."
          />
        ) : (
          <div className="space-y-3">
            {analysesList.map((analysis) => (
              <Link
                key={analysis.id}
                href={`/analyses/${analysis.id}` as Route}
                className="interactive-card group block"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2 lg:flex-1">
                    <h3 className="line-clamp-2 text-base font-semibold text-foreground">
                      {sanitizeOpportunityDisplayName({
                        caseName: analysis.caseName,
                        editalNumber: analysis.editalNumber,
                        agency: analysis.agency
                      })}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      {analysis.agency}{analysis.editalNumber ? ` | Edital/Pregão: ${analysis.editalNumber}` : ""}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {analysis.companyCheck?.companyName ?? "Empresa não identificada"} |{" "}
                      {formatCompanyIdentifier(analysis.competitorCnpj)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Sessão {formatOfficialSessionDateTime(analysis.sessionDate)}
                    </p>
                  </div>

                  <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:max-w-[40%] lg:justify-end">
                    <StatusBadge status={analysis.status} />
                    <StatusBadge status={analysis.overallRisk} />
                    {analysis.analysisSnapshots.length > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Consolidada
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Em andamento
                      </span>
                    )}
                    <span className="hidden items-center gap-1 text-xs font-medium text-primary opacity-0 transition-opacity group-hover:opacity-100 lg:flex">
                      Abrir análise
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </SectionCard>
    </WorkspacePage>
  );
}
