import Link from "next/link";
import { Plus, TrendingUp, AlertTriangle, CheckCircle2 } from "lucide-react";

import { OpportunityPipelineWorkspace } from "@/components/opportunities/opportunity-pipeline-workspace";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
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

  const highRisk = analyses.filter((a) => a.overallRisk === "HIGH").length;

  const approved = analyses.filter(
    (a) => normalizeOpportunityPipelineStage(a.opportunityPipelineStage) === "APROVADA"
  ).length;

  const pendingReview = analyses.filter(
    (a) => a.status === "PENDING_REVIEW"
  ).length;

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
    }
  }));

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Pipeline comercial"
        title="Onde vale a pena entrar agora"
        description="Priorize licitacoes com potencial real, evite risco alto e avance so no que faz sentido comercial."
        actions={
          <Button asChild className="bg-[#22C55E] text-white hover:bg-[#16A34A]">
            <Link href="/opportunities/new" className="gap-2">
              <Plus className="h-4 w-4" />
              Nova licitacao
            </Link>
          </Button>
        }
      />

      {/* KPIs MAIS ESTRATÉGICOS */}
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

      {/* CONTEXTO (IMPORTANTE PRA VALOR PERCEBIDO) */}
      <SectionCard
        title="Como usar este pipeline"
        subtitle="Use o board para tomar decisão, não só organizar tarefas."
      >
        <div className="grid gap-3 md:grid-cols-3">
          <InfoTip
            icon={TrendingUp}
            title="Priorize retorno"
            text="Avance apenas licitacoes com potencial comercial claro."
          />
          <InfoTip
            icon={AlertTriangle}
            title="Evite risco oculto"
            text="Revise itens com alerta antes de avançar no pipeline."
          />
          <InfoTip
            icon={CheckCircle2}
            title="Entre com segurança"
            text="Leve para aprovação apenas casos bem validados."
          />
        </div>
      </SectionCard>

      {/* BOARD */}
      <SectionCard
        title="Fluxo de decisão"
        subtitle="Os cards mais relevantes sobem automaticamente; arraste conforme sua decisão evolui."
      >
        <OpportunityPipelineWorkspace initialItems={boardItems} />
      </SectionCard>
    </WorkspacePage>
  );
}

/* COMPONENTE AUXILIAR */
function InfoTip({
  icon: Icon,
  title,
  text
}: {
  icon: any;
  title: string;
  text: string;
}) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-4">
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-[#2563EB]" />
        <p className="font-semibold text-sm text-[#0B0F1A]">{title}</p>
      </div>
      <p className="mt-2 text-sm text-[#475467] leading-6">{text}</p>
    </div>
  );
}
