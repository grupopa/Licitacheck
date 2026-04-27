import { OpportunityPipelineWorkspace } from "@/components/opportunities/opportunity-pipeline-workspace";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import { requireCurrentUser, resolveAuthenticatedAppEntryPath } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireCurrentUser();
  const preferredEntryPath = await resolveAuthenticatedAppEntryPath(user.id);

  if (preferredEntryPath !== "/dashboard") {
    redirect(preferredEntryPath);
  }

  const analyses = await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  const boardItems = analyses.map((analysis) => ({
    id: analysis.id,
    caseName: analysis.caseName,
    editalNumber: analysis.editalNumber,
    agency: analysis.agency,
    procurementObject: analysis.opportunityAssessment?.procurementObject ?? null,
    sessionDate: analysis.sessionDate.toISOString(),
    displaySessionDate: resolveOpportunityDisplaySessionDate(analysis),
    status: analysis.status,
    overallRisk: analysis.overallRisk,
    opportunityPipelineStage: analysis.opportunityPipelineStage,
    opportunityAssessment: {
      commercialScore: analysis.opportunityAssessment?.commercialScore ?? null,
      estimatedTotalValueCents:
        analysis.opportunityAssessment?.estimatedTotalValueCents ?? null,
      executiveStatus: analysis.opportunityAssessment?.executiveStatus ?? null
    },
    isProcessing: !analysis.opportunityAssessment
  }));

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      <OpportunityPipelineWorkspace initialItems={boardItems} />
    </WorkspacePage>
  );
}
