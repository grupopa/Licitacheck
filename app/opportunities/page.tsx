import Link from "next/link";
import { Plus, Search } from "lucide-react";

import { OpportunityPipelineBoard } from "@/components/opportunities/opportunity-pipeline-board";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import {
  MetricCard,
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { normalizeOpportunityPipelineStage } from "@/lib/opportunity-pipeline";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function OpportunitiesPage() {
  const user = await requireCurrentUser();
  const analyses = await listOpportunityAnalyses(user.id).catch(() => undefined);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  const total = analyses.length;
  const highRisk = analyses.filter((analysis) => analysis.overallRisk === "HIGH").length;
  const approved = analyses.filter(
    (analysis) => normalizeOpportunityPipelineStage(analysis.opportunityPipelineStage) === "APROVADA"
  ).length;
  const pendingReview = analyses.filter((analysis) => analysis.status === "PENDING_REVIEW").length;

  const boardItems = analyses.map((analysis) => ({
    id: analysis.id,
    caseName: analysis.caseName,
    agency: analysis.agency,
    sessionDate: analysis.sessionDate.toISOString(),
    status: analysis.status,
    overallRisk: analysis.overallRisk,
    opportunityPipelineStage: analysis.opportunityPipelineStage,
    opportunityAssessment: {
      commercialScore: analysis.opportunityAssessment?.commercialScore ?? null,
      estimatedTotalValueCents: analysis.opportunityAssessment?.estimatedTotalValueCents ?? null
    }
  }));

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Agir"
        title="Pipeline de oportunidades"
        description="Organize a esteira comercial da licitacao da triagem inicial ate a decisao."
        actions={
          <Button asChild className="bg-[#22C55E] text-white hover:bg-[#16A34A]">
            <Link href="/opportunities/new" className="gap-2">
              <Plus className="h-4 w-4" />
              Nova oportunidade
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Itens no pipeline" value={String(total)} hint="Total consolidado" />
        <MetricCard
          label="Pendentes de revisao"
          value={String(pendingReview)}
          hint="Aguardando leitura humana"
          tone={pendingReview > 0 ? "warning" : "neutral"}
        />
        <MetricCard
          label="Risco alto"
          value={String(highRisk)}
          hint="Precisam de decisao rapida"
          tone={highRisk > 0 ? "danger" : "neutral"}
        />
        <MetricCard
          label="Aprovadas"
          value={String(approved)}
          hint="Prontas para acao comercial"
          tone={approved > 0 ? "success" : "neutral"}
        />
      </div>

      <SectionCard
        title="Fluxo comercial"
        subtitle="Arraste os cards para mover cada oportunidade entre as etapas."
      >
        {analyses.length === 0 ? (
          <EmptyState
            icon={Search}
            title="Nenhuma oportunidade no pipeline"
            description="Inicie a primeira analise para organizar seu fluxo comercial."
          />
        ) : (
          <OpportunityPipelineBoard initialItems={boardItems} />
        )}
      </SectionCard>
    </WorkspacePage>
  );
}
