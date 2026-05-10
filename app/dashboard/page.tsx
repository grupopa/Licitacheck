import { OpportunityPipelineWorkspace } from "@/components/opportunities/opportunity-pipeline-workspace";
import type { OpportunityPipelineBoardItem } from "@/components/opportunities/opportunity-pipeline-board";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/src/lib/bidding/resolve-public-bidding-identity";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireCurrentUser();
  // Dashboard é acedido diretamente — sem redirect por entry path

  const analyses = await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  const boardItems: OpportunityPipelineBoardItem[] = analyses.map((a) => {
    const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(a);

    return {
    id: a.id,
    caseName: a.caseName,
    editalNumber: formatPublicBiddingDisplay(publicIdentity),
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
          estimatedTotalValueCents: a.opportunityAssessment.estimatedTotalValueCents ?? null,
          executiveStatus: a.opportunityAssessment.executiveStatus
        }
      : null,
    isProcessing: !a.opportunityAssessment
    };
  });

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      <OpportunityPipelineWorkspace initialItems={boardItems} />
    </WorkspacePage>
  );
}
