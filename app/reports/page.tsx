import type { Route } from "next";
import Link from "next/link";
import { FileText, ExternalLink, Plus } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { getAnalysisKindLabel, getAnalysisReportPath } from "@/lib/analysis";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { getReportsIndex } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const user = await requireCurrentUser();
  const reports = await getReportsIndex(user.id).catch(() => undefined);
  const canAccessCompetitor = user.subscription.plan.key !== "FREE_TRIAL";

  if (reports === undefined) {
    return <DatabaseUnavailableState />;
  }

  return (
    <div className="p-6 lg:p-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex items-end justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-[#0B0F1A]">Relatórios</h2>
            <p className="mt-1 text-sm text-[#475467]">
              Documentos gerados a partir das análises
            </p>
          </div>
          <div className="flex gap-2">

            {canAccessCompetitor && (
              <Button asChild size="sm" variant="outline" className="gap-2 hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]">
                <Link href="/analyses/new">
                  <Plus className="h-4 w-4" />
                  Concorrente
                </Link>
              </Button>
            )}
            <Button asChild size="sm" variant="outline" className="gap-2 hover:bg-[#22C55E] hover:text-white hover:border-[#22C55E]">
              <Link href="/opportunities/new">
                <Plus className="h-4 w-4" />
                Oportunidade
              </Link>
            </Button>
          </div>
        </div>

        {/* Content */}
        {reports.length === 0 ? (
          <div className="flex min-h-[400px] items-center justify-center rounded-xl border border-[#E5E7EB] bg-white">
            <EmptyState
              icon={FileText}
              title="Nenhum relatório encontrado"
              description="Os relatórios aparecerão aqui após a primeira análise ser processada."
            />
          </div>
        ) : (
          <div className="space-y-3">
            {reports.map((report) => (
              <ReportCard key={report.id} report={report} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ReportCard({ report }: { report: any }) {
  const isOpportunity = report.analysis.kind === "OPPORTUNITY_SCOUT";
  const targetLabel = isOpportunity
    ? report.analysis.opportunityAssessment?.procurementObject ?? "Objeto não estruturado"
    : report.analysis.companyCheck?.companyName ?? "Empresa em verificação";

  const targetSubtext = isOpportunity
    ? "Análise de oportunidade"
    : formatCompanyIdentifier(report.analysis.competitorCnpj);

  return (
    <Link
      href={
        getAnalysisReportPath(report.analysis.kind, report.analysisId) as Route
      }
      className="block rounded-xl border border-[#E5E7EB] bg-white p-6 transition-shadow hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-3">
          {/* Title */}
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex rounded-md bg-[#EFF6FF] px-2 py-0.5 text-xs font-medium text-[#2563EB]">
                {getAnalysisKindLabel(report.analysis.kind)}
              </span>
            </div>
            <h3 className="mt-2 text-lg font-semibold text-[#0B0F1A]">{report.title}</h3>
            {report.summary && (
              <p className="mt-1 text-sm text-[#9CA3AF]">{report.summary}</p>
            )}
          </div>

          {/* Analysis info */}
          <div>
            <p className="text-sm font-medium text-[#0B0F1A]">{report.analysis.caseName}</p>
            <p className="mt-0.5 text-sm text-[#9CA3AF]">{report.analysis.editalNumber}</p>
          </div>

          {/* Target */}
          <div>
            <p className="text-sm text-[#475467]">{targetLabel}</p>
            <p className="mt-0.5 text-xs text-[#9CA3AF]">{targetSubtext}</p>
          </div>

          {/* Meta row */}
          <div className="flex items-center gap-4 text-xs text-[#9CA3AF]">
            <span>
              Gerado em {report.generatedAt ? formatDateTime(report.generatedAt) : "Pendente"}
            </span>
          </div>
        </div>

        {/* Right side */}
        <div className="flex shrink-0 flex-col items-end gap-3">
          <StatusBadge status={report.analysis.overallRisk} />
          <div className="flex items-center gap-1.5 text-sm font-medium text-[#2563EB]">
            <span>Abrir</span>
            <ExternalLink className="h-4 w-4" />
          </div>
        </div>
      </div>
    </Link>
  );
}
