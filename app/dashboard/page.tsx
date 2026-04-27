import { OpportunityPipelineWorkspace } from "@/components/opportunities/opportunity-pipeline-workspace";
import type { OpportunityPipelineBoardItem } from "@/components/opportunities/opportunity-pipeline-board";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import { requireCurrentUser, resolveAuthenticatedAppEntryPath } from "@/server/auth/session";
import { createRouteMemoryCache, getSharedRouteCache, setSharedRouteCache } from "@/server/http/route-cache";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

const dashboardBoardCache = createRouteMemoryCache<OpportunityPipelineBoardItem[]>({
  maxEntries: 200
});
const dashboardBoardCacheTtlMs = 30 * 1000;

export default async function DashboardPage() {
  const user = await requireCurrentUser();
  const preferredEntryPath = await resolveAuthenticatedAppEntryPath(user.id);

  if (preferredEntryPath !== "/dashboard") {
    redirect(preferredEntryPath);
  }

  const cacheKey = `dashboard:board:v1:${user.id}`;
  const cachedBoardItems = await getSharedRouteCache({
    memoryCache: dashboardBoardCache,
    key: cacheKey
  });
  const boardItems = cachedBoardItems?.value ?? await loadDashboardBoardItems(user.id);

  if (boardItems === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!cachedBoardItems) {
    void setSharedRouteCache({
      memoryCache: dashboardBoardCache,
      key: cacheKey,
      value: boardItems,
      ttlMs: dashboardBoardCacheTtlMs
    });
  }

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      <OpportunityPipelineWorkspace initialItems={boardItems} />
    </WorkspacePage>
  );
}

async function loadDashboardBoardItems(userId: string) {
  const analyses = await listOpportunityAnalyses(userId).catch(() => undefined);

  return analyses?.map((analysis) => ({
    id: analysis.id,
    caseName: analysis.caseName,
    editalNumber: analysis.editalNumber ?? "",
    agency: analysis.agency ?? "",
    procurementObject: analysis.opportunityAssessment?.procurementObject ?? null,
    sessionDate: analysis.sessionDate.toISOString(),
    displaySessionDate: resolveOpportunityDisplaySessionDate(analysis),
    status: analysis.status,
    overallRisk: analysis.overallRisk,
    opportunityPipelineStage: analysis.opportunityPipelineStage,
    opportunityAssessment: analysis.opportunityAssessment
      ? {
          commercialScore: analysis.opportunityAssessment.commercialScore ?? null,
          estimatedTotalValueCents:
            analysis.opportunityAssessment.estimatedTotalValueCents ?? null,
          executiveStatus: analysis.opportunityAssessment.executiveStatus
        }
      : null,
    isProcessing: !analysis.opportunityAssessment
  }) satisfies OpportunityPipelineBoardItem);
}
