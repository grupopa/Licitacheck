import type { Route } from "next";
import Link from "next/link";
import { ArrowRight, FileText, Lock, Plus, ShieldAlert } from "lucide-react";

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
import { getAnalysisKindLabel, getAnalysisReportPath } from "@/lib/analysis";
import { formatDateTime } from "@/lib/format";
import {
  canAccessWorkspaceModule,
  getWorkspaceModuleRequirement
} from "@/lib/tool-suite-access";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/src/lib/bidding/resolve-public-bidding-identity";
import { requireCurrentUser } from "@/server/auth/session";
import { getReportsIndex } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

type ReportItem = Awaited<ReturnType<typeof getReportsIndex>>[number];

export default async function ReportsPage() {
  const user = await requireCurrentUser();
  const reports = await getReportsIndex(user.id).catch(() => undefined);
  const reportsRequirement = getWorkspaceModuleRequirement(user.subscription.plan.key, "REPORTS");
  const canAccessCompetitor = canAccessWorkspaceModule(
    user.subscription.plan.key,
    "COMPETITOR_ANALYSIS"
  );

  if (reports === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!reportsRequirement.allowed) {
    return (
      <WorkspacePage>
        <WorkspaceHeader
          eyebrow="Relatorios"
          title="Relatorios executivos"
          description="Leituras consolidadas para compartilhamento e tomada de decisao."
          actions={
            <Button asChild>
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Modulo bloqueado no plano atual"
          subtitle={`Disponivel a partir do plano ${reportsRequirement.requiredPlanLabel}.`}
        >
          <div className="subtle-card border-dashed px-5 py-5">
            <div className="flex items-start gap-3">
              <span className="icon-tile border-border/80 bg-card text-muted-foreground">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Relatorios executivos indisponiveis no plano atual
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Faca upgrade para liberar historico consolidado de relatorios e acesso de impressao
                  operacional.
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

  const totalReports = reports.length;
  const highRiskReports = reports.filter((report) => report.analysis.overallRisk === "HIGH").length;
  const opportunityReports = reports.filter((report) => report.analysis.kind === "OPPORTUNITY_SCOUT").length;

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Relatorios"
        title="Relatorios executivos"
        description="Biblioteca enxuta para abrir relatorios consolidados sem excesso de contexto repetido."
        actions={
          <Button asChild>
            <Link href="/opportunities/new" className="gap-2">
              <Plus className="h-4 w-4" />
              Nova licitacao
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <MetricCard label="Total de relatorios" value={String(totalReports)} hint="Base consolidada" />
        <MetricCard
          label="Risco alto"
          value={String(highRiskReports)}
          hint="Demandam revisao prioritaria"
          tone={highRiskReports > 0 ? "danger" : "neutral"}
        />
        <MetricCard
          label="Licitacoes"
          value={String(opportunityReports)}
          hint={
            canAccessCompetitor
              ? "Relatorios ligados a decisao de participacao"
              : "Relatorios ligados a licitacoes"
          }
          tone="info"
        />
      </div>

      <SectionCard
        title="Resultados consolidados"
        subtitle="Lista executiva de relatorios para consulta e exportacao."
      >
        {reports.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="Nenhum relatorio encontrado"
            description="Assim que uma analise for concluida, o relatorio aparecera aqui."
          />
        ) : (
          <div className="space-y-3">
            {reports.map((report) => (
              <ReportCard key={report.id} report={report} />
            ))}
          </div>
        )}
      </SectionCard>
    </WorkspacePage>
  );
}

function ReportCard({ report }: { report: ReportItem }) {
  const detailLine = buildReportExecutiveSubtitle(report);
  const contextLine = buildReportContextLine(report);

  return (
    <Link
      href={getAnalysisReportPath(report.analysis.kind, report.analysisId) as Route}
      className="interactive-card block"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-full border border-primary/15 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
              {getAnalysisKindLabel(report.analysis.kind)}
            </span>
            <StatusBadge status={report.analysis.overallRisk} />
          </div>
          <h3 className="text-base font-semibold text-foreground">{report.title}</h3>
          <p className="text-sm text-muted-foreground">{detailLine}</p>
          {contextLine ? (
            <p className="line-clamp-2 text-sm text-muted-foreground">{contextLine}</p>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col items-start gap-2 lg:items-end">
          <p className="text-xs text-muted-foreground">
            Gerado em {report.generatedAt ? formatDateTime(report.generatedAt) : "Pendente"}
          </p>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
            Abrir relatorio
            <ArrowRight className="h-4 w-4" />
          </span>
          {report.analysis.overallRisk === "HIGH" ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-xs font-semibold text-[#991B1B]">
              <ShieldAlert className="h-3.5 w-3.5" />
              Revisar riscos
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}

function buildReportExecutiveSubtitle(report: ReportItem) {
  const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(report.analysis);
  const edital = `Edital/Pregão: ${formatPublicBiddingDisplay(publicIdentity)}`;
  return [report.analysis.caseName, edital].filter(Boolean).join(" • ");
}

function buildReportContextLine(report: ReportItem) {
  if (report.analysis.kind === "OPPORTUNITY_SCOUT") {
    return report.analysis.opportunityAssessment?.procurementObject?.trim() || report.analysis.agency;
  }

  return report.analysis.companyCheck?.companyName?.trim() || report.analysis.agency;
}
