import Link from "next/link";
import dynamicImport from "next/dynamic";
import { Gavel, Lock, Plus } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { getToolSuiteFeatureRequirement } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";
import { getUserBidAutomationSummary } from "@/server/services/opportunity/opportunity-bid-automation-service";

export const dynamic = "force-dynamic";

// Componentes temporariamente desabilitados - aguardando reimplementação
// TODO: Recriar OpportunityBidAutomationStatus e OpportunityBiddingModule

function BidAutomationPlaceholder() {
  return <div className="h-28 animate-pulse rounded-2xl border border-border bg-background" />;
}

function BiddingModulePlaceholder() {
  return <div className="h-64 animate-pulse rounded-2xl border border-border bg-background" />;
}

export default async function OpportunityBiddingPage() {
  const user = await requireCurrentUser();
  const bidRequirement = getToolSuiteFeatureRequirement(user.subscription.plan.key, "BID_AUTOMATION");

  if (!bidRequirement.allowed) {
    return (
      <WorkspacePage>
        <WorkspaceHeader
          eyebrow="Ferramentas de pregão"
          title="Lance automático com guardrails"
          description="Recurso premium para execução de lances com estratégia e controle de risco."
          actions={
            <Button asChild className="bg-primary text-primary-foreground hover:bg-primary/95">
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Módulo bloqueado no plano atual"
          subtitle={`Disponível a partir do plano ${bidRequirement.requiredPlanLabel}.`}
        >
          <div className="rounded-xl border border-dashed border-border bg-muted px-5 py-5">
            <div className="flex items-start gap-3">
              <span className="rounded-lg border border-border bg-background p-2 text-muted-foreground">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Automação de lances indisponível no plano atual
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Faça upgrade para liberar simulação automática, configuração de estratégia e modo live
                  com guardrails.
                </p>
                <Button asChild size="sm" className="mt-3 bg-primary text-primary-foreground hover:bg-primary/95">
                  <Link href="/pricing">Ir para planos</Link>
                </Button>
              </div>
            </div>
          </div>
        </SectionCard>
      </WorkspacePage>
    );
  }

  const [analyses, automationSummary] = await Promise.all([
    listOpportunityAnalyses(user.id).catch(() => undefined),
    getUserBidAutomationSummary({
      userId: user.id,
      limit: 10
    }).catch(() => ({
      enabledProfiles: 0,
      autoDryRunProfiles: 0,
      autoLiveProfiles: 0,
      simulatedTodayProfiles: 0,
      lastSimulatedAt: null,
      items: []
    }))
  ]);

  if (analyses === undefined) {
    return <DatabaseUnavailableState />;
  }

  const options = analyses.map((analysis) => ({
    id: analysis.id,
    caseName: analysis.caseName,
    agency: analysis.agency,
    sessionDate: analysis.sessionDate.toISOString()
  }));

  return (
    <WorkspacePage>
      <Breadcrumb
        items={[
          { label: "Minhas Licitações", href: "/opportunities" },
          { label: "Lance automático" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Ferramentas de pregão"
        title="Lance automático com guardrails"
        description="Configure estratégia por licitação, rode simulação e habilite modo live com limites de risco."
        actions={
          <Button asChild className="bg-success text-success-foreground hover:bg-success/90">
            <Link href="/opportunities/new" className="gap-2">
              <Plus className="h-4 w-4" />
              Nova licitação
            </Link>
          </Button>
        }
      />

      <BidAutomationPlaceholder />

      <SectionCard
        title="Módulo de lances"
        subtitle="Sem fluxo paralelo: esta tela reutiliza a mesma estratégia de lances da análise da licitação."
      >
        {options.length === 0 ? (
          <EmptyState
            icon={Gavel}
            title="Nenhuma licitação disponível"
            description="Crie uma licitação primeiro para liberar simulação e configuração de lance automático."
          />
        ) : (
          <BiddingModulePlaceholder />
        )}
      </SectionCard>
    </WorkspacePage>
  );
}
