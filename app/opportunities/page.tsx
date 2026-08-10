import { OpportunityPipelineWorkspace } from "@/components/opportunities/opportunity-pipeline-workspace";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { sanitizeOpportunityDisplayName } from "@/lib/opportunity-display";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import { readAiInsightFromAnalysisSnapshot } from "@/lib/analysis-snapshot";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/server/domain/bidding/resolve-bidding-identity";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function OpportunitiesPage() {
  const user = await requireCurrentUser();
  const analyses = await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  const boardItems = analyses.map((analysis) => {
    const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(analysis);
    const latestAiInsight = analysis.analysisSnapshots[0]?.contentSnapshot
      ? readAiInsightFromAnalysisSnapshot(analysis.analysisSnapshots[0].contentSnapshot)
      : null;

    return {
    id: analysis.id,
    caseName: sanitizeOpportunityDisplayName({
      caseName: analysis.caseName,
      editalNumber: formatPublicBiddingDisplay(publicIdentity),
      procurementObject: analysis.opportunityAssessment?.procurementObject,
      agency: analysis.agency
    }),
    editalNumber: formatPublicBiddingDisplay(publicIdentity),
    pncpControlNumber: analysis.pncpControlNumber,
    agency: analysis.agency,
    procurementObject: analysis.opportunityAssessment?.procurementObject ?? null,
    sessionDate: analysis.sessionDate.toISOString(),
    displaySessionDate: resolveOpportunityDisplaySessionDate(analysis),
    status: analysis.status,
    overallRisk: analysis.overallRisk,
    opportunityPipelineStage: analysis.opportunityPipelineStage,
    hasPendingProposal: analysis.proposals.length > 0,
    hasActiveBidAutomation: Boolean(analysis.bidProfile?.isEnabled),
    opportunityAssessment: {
      commercialScore: analysis.opportunityAssessment?.commercialScore ?? null,
      estimatedTotalValueCents:
        analysis.opportunityAssessment?.estimatedTotalValueCents ?? null,
      executiveStatus: analysis.opportunityAssessment?.executiveStatus ?? null,
      submissionMethod: analysis.opportunityAssessment?.submissionMethod ?? "UNKNOWN",
      submissionUrl: analysis.opportunityAssessment?.submissionUrl ?? null,
      submissionEmail: analysis.opportunityAssessment?.submissionEmail ?? null,
      submissionInstructions: analysis.opportunityAssessment?.submissionInstructions ?? null
    },
    aiFinalDecision: latestAiInsight?.finalDecision?.decision ?? null,
    isProcessing: !analysis.opportunityAssessment,
    attachmentsCount: analysis._count?.editalFiles ?? 0
    };
  });

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      <Breadcrumb
        items={[
          { label: "Minhas Licitações", href: "/opportunities" }
        ]}
        className="mb-3"
      />
      <OpportunityPipelineWorkspace initialItems={boardItems} />
    </WorkspacePage>
  );
}
