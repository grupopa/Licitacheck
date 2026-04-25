import { OpportunityPipelineWorkspace } from "@/components/opportunities/opportunity-pipeline-workspace";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { SectionCard, WorkspacePage } from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import { listOpportunityPipelineColumns } from "@/server/services/opportunity/opportunity-pipeline-column-service";
import { listOpportunityPipelineManualCards } from "@/server/services/opportunity/opportunity-pipeline-manual-card-service";
import type { OpportunityPipelineColumnRecord } from "@/server/services/opportunity/opportunity-pipeline-column-service";
import type { OpportunityPipelineManualCardRecord } from "@/server/services/opportunity/opportunity-pipeline-manual-card-service";

export const dynamic = "force-dynamic";

export default async function OpportunitiesPage() {
  const user = await requireCurrentUser();
  const [analyses, manualCards, columns] = await Promise.all([
    listOpportunityAnalyses(user.id).catch(() => undefined),
    listOpportunityPipelineManualCards(user.id).catch(
      () => [] as OpportunityPipelineManualCardRecord[]
    ),
    listOpportunityPipelineColumns(user.id).catch(() => [] as OpportunityPipelineColumnRecord[])
  ]);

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
    <WorkspacePage>
      <SectionCard
        title="Kanban"
        subtitle="Organize suas licitações e cards manuais do seu jeito."
      >
        <OpportunityPipelineWorkspace
          initialItems={boardItems}
          initialManualCards={manualCards}
          initialColumns={columns}
        />
      </SectionCard>
    </WorkspacePage>
  );
}
