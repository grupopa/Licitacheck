import Link from "next/link";
import dynamicImport from "next/dynamic";
import { Gavel, Lock, Plus } from "lucide-react";

import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { EmptyState } from "@/components/shared/empty-state";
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

const OpportunityBidAutomationStatus = dynamicImport(
  () =>
    import("@/components/opportunities/opportunity-bid-automation-status").then(
      (mod) => mod.OpportunityBidAutomationStatus
    ),
  { loading: () => <div className="h-28 animate-pulse rounded-2xl border border-border bg-card" /> }
);
const OpportunityBiddingModule = dynamicImport(
  () =>
    import("@/components/opportunities/opportunity-bidding-module").then(
      (mod) => mod.OpportunityBiddingModule
    ),
  { loading: () => <div className="h-64 animate-pulse rounded-2xl border border-border bg-card" /> }
);

export default async function OpportunityBiddingPage() {
  const user = await requireCurrentUser();
  const bidRequirement = getToolSuiteFeatureRequirement(user.subscription.plan.key, "BID_AUTOMATION");

  if (!bidRequirement.allowed) {
    return (
      <WorkspacePage>
        <WorkspaceHeader
          eyebrow="Ferramentas de pregao"
          title="Lance automatico com guardrails"
          description="Recurso premium para execucao de lances com estrategia e controle de risco."
          actions={
            <Button asChild className="bg-primary text-primary-foreground hover:bg-primary/95">
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Modulo bloqueado no plano atual"
          subtitle={`Disponivel a partir do plano ${bidRequirement.requiredPlanLabel}.`}
        >
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-background px-5 py-5 dark:border-[#2B3A55] dark:bg-[#111C31]">
            <div className="flex items-start gap-3">
              <span className="rounded-lg border border-[#CBD5E1] bg-white p-2 text-muted-foreground dark:border-[#2B3A55] dark:bg-[#0F172A] dark:text-[#94A3B8]">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground dark:text-[#E2E8F0]">
                  Automacao de lances indisponivel no plano atual
                </p>
                <p className="mt-1 text-sm text-muted-foreground dark:text-[#94A3B8]">
                  Faca upgrade para liberar simulacao automatica, configuracao de estrategia e modo live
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
      <WorkspaceHeader
        eyebrow="Ferramentas de pregao"
        title="Lance automatico com guardrails"
        description="Configure estrategia por licitacao, rode simulacao e habilite modo live com limites de risco."
        actions={
          <Button asChild className="bg-success text-success-foreground hover:bg-success/90">
            <Link href="/opportunities/new" className="gap-2">
              <Plus className="h-4 w-4" />
              Nova licitacao
            </Link>
          </Button>
        }
      />

      <OpportunityBidAutomationStatus initialSummary={automationSummary} />

      <SectionCard
        title="Modulo de lances"
        subtitle="Sem fluxo paralelo: esta tela reutiliza a mesma estrategia de lances da analise da licitacao."
      >
        {options.length === 0 ? (
          <EmptyState
            icon={Gavel}
            title="Nenhuma licitacao disponivel"
            description="Crie uma licitacao primeiro para liberar simulacao e configuracao de lance automatico."
          />
        ) : (
          <OpportunityBiddingModule opportunities={options} />
        )}
      </SectionCard>
    </WorkspacePage>
  );
}
