import type { Route } from "next";
import Link from "next/link";
import { ArrowRight, FileText, Plus, ShieldAlert, TrendingUp } from "lucide-react";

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
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { getReportsIndex } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

type ReportItem = Awaited<ReturnType<typeof getReportsIndex>>[number];

export default async function ReportsPage() {
  const user = await requireCurrentUser();
  const reports = await getReportsIndex(user.id).catch(() => undefined);
  const canAccessCompetitor = user.subscription.plan.key !== "FREE_TRIAL";

  if (reports === undefined) {
    return <DatabaseUnavailableState />;
  }

  const totalReports = reports.length;
  const highRiskReports = reports.filter((report) => report.analysis.overallRisk === "HIGH").length;
  const opportunityReports = reports.filter(
    (report) => report.analysis.kind === "OPPORTUNITY_SCOUT"
  ).length;
  const competitorReports = totalReports - opportunityReports;

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Relatorios"
        title="Relatorios executivos"
        description="Leituras consolidadas para compartilhamento, impressao e tomada de decisao."
        actions={
          <>
            {canAccessCompetitor ? (
              <Button asChild variant="outline" className="border-[#E5E7EB]">
                <Link href="/analyses/new" className="gap-2">
                  <Plus className="h-4 w-4" />
                  Novo concorrente
                </Link>
              </Button>
            ) : null}
            <Button asChild className="bg-[#22C55E] text-white hover:bg-[#16A34A]">
              <Link href="/opportunities/new" className="gap-2">
                <Plus className="h-4 w-4" />
                Nova oportunidade
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Total de relatorios" value={String(totalReports)} hint="Base consolidada" />
        <MetricCard
          label="Risco alto"
          value={String(highRiskReports)}
          hint="Demandam revisao prioritaria"
          tone={highRiskReports > 0 ? "danger" : "neutral"}
        />
        <MetricCard
          label="Oportunidades"
          value={String(opportunityReports)}
          hint="Analises de participacao"
          tone="info"
        />
        <MetricCard
          label="Concorrentes"
          value={String(competitorReports)}
          hint="Auditorias por CNPJ"
          tone="neutral"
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
  const isOpportunity = report.analysis.kind === "OPPORTUNITY_SCOUT";
  const targetLabel = isOpportunity
    ? report.analysis.opportunityAssessment?.procurementObject ?? "Objeto nao estruturado"
    : report.analysis.companyCheck?.companyName ?? "Empresa em verificacao";

  const targetSubtext = isOpportunity
    ? "Analise de oportunidade"
    : formatCompanyIdentifier(report.analysis.competitorCnpj);

  return (
    <Link
      href={getAnalysisReportPath(report.analysis.kind, report.analysisId) as Route}
      className="block rounded-lg border border-[#E5E7EB] bg-white px-4 py-4 transition-colors hover:bg-[#F8FAFC]"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-full border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 py-1 text-xs font-semibold text-[#2563EB]">
              {getAnalysisKindLabel(report.analysis.kind)}
            </span>
            <StatusBadge status={report.analysis.overallRisk} />
          </div>
          <h3 className="text-base font-semibold text-[#0B0F1A]">{report.title}</h3>
          <p className="text-sm text-[#475467]">
            {report.analysis.caseName} | Edital {report.analysis.editalNumber}
          </p>
          <p className="text-sm text-[#475467]">{targetLabel}</p>
          <p className="text-xs text-[#9CA3AF]">{targetSubtext}</p>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-2 lg:items-end">
          <p className="inline-flex items-center gap-1 text-xs text-[#475467]">
            <TrendingUp className="h-3.5 w-3.5 text-[#2563EB]" />
            Gerado em {report.generatedAt ? formatDateTime(report.generatedAt) : "Pendente"}
          </p>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#2563EB]">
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
