import { OpportunityPipelineWorkspace } from "@/components/opportunities/opportunity-pipeline-workspace";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import {
  MetricCard,
  SectionCard,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { normalizeOpportunityPipelineStage } from "@/lib/opportunity-pipeline";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import { listOpportunityPipelineManualCards } from "@/server/services/opportunity/opportunity-pipeline-manual-card-service";
import type { OpportunityPipelineManualCardRecord } from "@/server/services/opportunity/opportunity-pipeline-manual-card-service";

export const dynamic = "force-dynamic";

export default async function OpportunitiesPage() {
  const user = await requireCurrentUser();
  const [analyses, manualCards] = await Promise.all([
    listOpportunityAnalyses(user.id).catch(() => undefined),
    listOpportunityPipelineManualCards(user.id).catch(
      () => [] as OpportunityPipelineManualCardRecord[]
    )
  ]);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  const total = analyses.length;

  const highRisk = analyses.filter((a) => a.overallRisk === "HIGH").length;

  const approved = analyses.filter(
    (a) => normalizeOpportunityPipelineStage(a.opportunityPipelineStage) === "APROVADA"
  ).length;

  const pendingReview = analyses.filter(
    (a) => a.status === "PENDING_REVIEW"
  ).length;
  const processingCount = analyses.filter((analysis) => !analysis.opportunityAssessment).length;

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
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Pipeline total"
          value={String(total)}
          hint="Licitacoes em analise"
        />

        <MetricCard
          label="Ação necessária"
          value={String(pendingReview)}
          hint="Itens aguardando decisão"
          tone={pendingReview > 0 ? "warning" : "neutral"}
        />

        <MetricCard
          label="Processando"
          value={String(processingCount)}
          hint="Editais com dados ainda em análise"
          tone={processingCount > 0 ? "info" : "neutral"}
        />

        <MetricCard
          label="Risco alto"
          value={String(highRisk)}
          hint="Evitar ou revisar"
          tone={highRisk > 0 ? "danger" : "neutral"}
        />

        <MetricCard
          label="Boas licitacoes"
          value={String(approved)}
          hint="Prontas para avançar"
          tone={approved > 0 ? "success" : "neutral"}
        />
      </div>

      <SectionCard
        title="Fluxo de decisão"
        subtitle="Os cards mais relevantes sobem automaticamente; arraste conforme sua decisão evolui."
      >
        <OpportunityPipelineWorkspace initialItems={boardItems} initialManualCards={manualCards} />
      </SectionCard>
    </WorkspacePage>
  );
}
