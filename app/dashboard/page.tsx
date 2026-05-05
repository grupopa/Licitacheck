import { DashboardOverview } from "@/components/dashboard/dashboard-overview";
import { OpportunityPipelineWorkspace } from "@/components/opportunities/opportunity-pipeline-workspace";
import type { OpportunityPipelineBoardItem } from "@/components/opportunities/opportunity-pipeline-board";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import { requireCurrentUser, resolveAuthenticatedAppEntryPath } from "@/server/auth/session";
import { createRouteMemoryCache, getSharedRouteCache, setSharedRouteCache } from "@/server/http/route-cache";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import { redirect } from "next/navigation";
import type { RecommendationItem } from "@/components/dashboard/recommendation-list";
import type { LicitacaoRow } from "@/components/dashboard/licitacoes-table";

export const dynamic = "force-dynamic";

type AnalysisItem = Awaited<ReturnType<typeof listOpportunityAnalyses>>[number];

const dashboardCache = createRouteMemoryCache<AnalysisItem[]>({
  maxEntries: 200
});
const dashboardCacheTtlMs = 30 * 1000;

export default async function DashboardPage() {
  const user = await requireCurrentUser();
  const preferredEntryPath = await resolveAuthenticatedAppEntryPath(user.id);

  if (preferredEntryPath !== "/dashboard") {
    redirect(preferredEntryPath);
  }

  const cacheKey = `dashboard:v3:${user.id}`;
  const cachedItems = await getSharedRouteCache({
    memoryCache: dashboardCache,
    key: cacheKey
  });
  const analyses = cachedItems?.value ?? await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!cachedItems) {
    void setSharedRouteCache({
      memoryCache: dashboardCache,
      key: cacheKey,
      value: analyses,
      ttlMs: dashboardCacheTtlMs
    });
  }

  // KPI counts
  const participarList = analyses.filter(
    (a) => a.opportunityAssessment?.executiveStatus === "PRIORIZAR"
  );
  const naoParticiparList = analyses.filter(
    (a) => a.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
  );

  const analisadas = analyses.length;
  const oportunidades = participarList.length;
  const participar = participarList.length;
  const naoParticipar = naoParticiparList.length;

  // Recommendation list (last 8 with a decision)
  const recommendations: RecommendationItem[] = analyses
    .filter((a) => a.opportunityAssessment?.executiveStatus != null)
    .slice(0, 8)
    .map((a) => ({
      id: a.id,
      badge:
        a.opportunityAssessment?.executiveStatus === "PRIORIZAR"
          ? "PARTICIPAR"
          : "NAO_PARTICIPAR",
      title: a.caseName,
      agency: a.agency ?? "—",
      location: a.opportunityAssessment?.procurementObject?.slice(0, 40) ?? "—",
      value: a.opportunityAssessment?.estimatedTotalValueCents
        ? new Intl.NumberFormat("pt-BR", {
            style: "currency",
            currency: "BRL",
            maximumFractionDigits: 0
          }).format(a.opportunityAssessment.estimatedTotalValueCents / 100)
        : "—"
    }));

  // Licitacoes table (last 10)
  const licitacoes: LicitacaoRow[] = analyses.slice(0, 10).map((a) => {
    const status = a.opportunityAssessment?.executiveStatus;
    const recomendacao =
      status === "PRIORIZAR"
        ? "PARTICIPAR"
        : status === "NAO_PRIORIZAR"
          ? "NAO_PARTICIPAR"
          : "PENDENTE";

    const displayDate = resolveOpportunityDisplaySessionDate(a);

    return {
      id: a.id,
      modalidade: a.editalNumber?.split("/")[0] ?? "Pregão",
      numero: a.editalNumber ?? "—",
      orgao: a.agency ?? "—",
      objeto: a.opportunityAssessment?.procurementObject ?? a.caseName,
      valorEstimado: a.opportunityAssessment?.estimatedTotalValueCents
        ? new Intl.NumberFormat("pt-BR", {
            style: "currency",
            currency: "BRL",
            maximumFractionDigits: 0
          }).format(a.opportunityAssessment.estimatedTotalValueCents / 100)
        : "—",
      abertura: displayDate ?? new Date(a.sessionDate).toLocaleDateString("pt-BR"),
      recomendacao
    };
  });

  // Board items for kanban
  const boardItems: OpportunityPipelineBoardItem[] = analyses.map((a) => ({
    id: a.id,
    caseName: a.caseName,
    editalNumber: a.editalNumber ?? "",
    agency: a.agency ?? "",
    procurementObject: a.opportunityAssessment?.procurementObject ?? null,
    sessionDate: a.sessionDate.toISOString(),
    displaySessionDate: resolveOpportunityDisplaySessionDate(a),
    status: a.status,
    overallRisk: a.overallRisk,
    opportunityPipelineStage: a.opportunityPipelineStage,
    opportunityAssessment: a.opportunityAssessment
      ? {
          commercialScore: a.opportunityAssessment.commercialScore ?? null,
          estimatedTotalValueCents:
            a.opportunityAssessment.estimatedTotalValueCents ?? null,
          executiveStatus: a.opportunityAssessment.executiveStatus
        }
      : null,
    isProcessing: !a.opportunityAssessment
  }));

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      {/* KPI + chart + recommendations + table */}
      <DashboardOverview
        analisadas={analisadas}
        oportunidades={oportunidades}
        participar={participar}
        naoParticipar={naoParticipar}
        recommendations={recommendations}
        licitacoes={licitacoes}
      />

      {/* Kanban pipeline */}
      <OpportunityPipelineWorkspace initialItems={boardItems} />
    </WorkspacePage>
  );
}
