import { Suspense } from "react";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { CentroOperacionalLazy } from "@/components/agenda/centro-operacional-lazy";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { sanitizeOpportunityDisplayName } from "@/lib/opportunity-display";
import { resolveOpportunityDisplaySessionDate, resolveEffectiveEventDate } from "@/lib/opportunity-date-display";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis,
} from "@/server/domain/bidding/resolve-bidding-identity";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function AgendaPage() {
  const user = await requireCurrentUser();
  const analyses = await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  const pipelineItems = analyses.map((analysis) => {
    const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(analysis);

    return {
      id: analysis.id,
      caseName: sanitizeOpportunityDisplayName({
        caseName: analysis.caseName,
        editalNumber: formatPublicBiddingDisplay(publicIdentity),
        procurementObject: analysis.opportunityAssessment?.procurementObject,
        agency: analysis.agency,
      }),
      editalNumber: formatPublicBiddingDisplay(publicIdentity),
      pncpControlNumber: analysis.pncpControlNumber,
      agency: analysis.agency,
      procurementObject: analysis.opportunityAssessment?.procurementObject ?? null,
      sessionDate: analysis.sessionDate.toISOString(),
      effectiveEventDate: resolveEffectiveEventDate(analysis).toISOString(),
      displaySessionDate: resolveOpportunityDisplaySessionDate(analysis),
      status: analysis.status,
      overallRisk: analysis.overallRisk,
      opportunityPipelineStage: analysis.opportunityPipelineStage,
      hasPendingProposal: analysis.proposals.length > 0,
      hasActiveBidAutomation: Boolean(analysis.bidProfile?.isEnabled),
      opportunityAssessment: {
        commercialScore: analysis.opportunityAssessment?.commercialScore ?? null,
        estimatedTotalValueCents: analysis.opportunityAssessment?.estimatedTotalValueCents ?? null,
        executiveStatus: analysis.opportunityAssessment?.executiveStatus ?? null,
        submissionMethod: analysis.opportunityAssessment?.submissionMethod ?? "UNKNOWN",
        submissionUrl: analysis.opportunityAssessment?.submissionUrl ?? null,
        submissionEmail: analysis.opportunityAssessment?.submissionEmail ?? null,
        submissionInstructions: analysis.opportunityAssessment?.submissionInstructions ?? null
      },
    };
  });

  return (
    <>
      <Breadcrumb items={[{ label: "Centro operacional", href: "/agenda" }]} className="mb-3" />
      <CentroOperacionalLazy pipelineItems={pipelineItems} />
    </>
  );
}
