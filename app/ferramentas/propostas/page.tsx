import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import { ToolProposalModel } from "@/components/opportunities/tool-proposal-model";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { getToolSuiteFeatureRequirement, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/src/lib/bidding/resolve-public-bidding-identity";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function ProposalToolPage() {
  const user = await requireCurrentUser();
  const planKey = normalizeAppPlanKey(user.subscription.plan.key);
  const requirement = getToolSuiteFeatureRequirement(planKey, "PROPOSAL_AUTOMATION");
  const analyses = await listOpportunityAnalyses(user.id).catch(() => []);
  const opportunityOptions = analyses.map((analysis) => {
    const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(analysis);

    return {
    analysisId: analysis.id,
    caseName: analysis.caseName,
    agency: analysis.agency,
    editalNumber: formatPublicBiddingDisplay(publicIdentity),
    sessionDate: analysis.sessionDate.toISOString(),
    procurementObject: analysis.opportunityAssessment?.procurementObject ?? null,
    estimatedTotalValueCents: analysis.opportunityAssessment?.estimatedTotalValueCents ?? null,
    items: readOpportunityItems(analysis.opportunityAssessment?.itemsSnapshot)
    };
  });

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Ferramentas"
        title="Editor de propostas"
        description="Ambiente dedicado para revisar e editar os campos comerciais da proposta por licitação."
        actions={
          <Button
            asChild
            variant="outline"
            className="border-border dark:border-[#2B3A55] dark:bg-[#0F172A] dark:text-[#E2E8F0] dark:hover:bg-[#111C31]"
          >
            <Link href={"/ferramentas" as Route} className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar para ferramentas
            </Link>
          </Button>
        }
      />

      {requirement.allowed ? (
        <ToolProposalModel opportunities={opportunityOptions} />
      ) : (
        <LockedToolState requiredPlanLabel={requirement.requiredPlanLabel} />
      )}
    </WorkspacePage>
  );
}

function readOpportunityItems(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item, index) => {
      const record = item as Record<string, unknown>;
      const itemLabel =
        typeof record.itemLabel === "string" && record.itemLabel.trim()
          ? record.itemLabel
          : `Item ${index + 1}`;
      const itemDescription =
        typeof record.itemDescription === "string" && record.itemDescription.trim()
          ? record.itemDescription
          : itemLabel;

      return {
        id: `${typeof record.itemCode === "string" ? record.itemCode : "item"}-${index}`,
        label: itemLabel,
        description: itemDescription,
        quantity: typeof record.quantity === "number" ? record.quantity : null,
        unit: typeof record.unit === "string" ? record.unit : null,
        suggestedUnitPriceCents: null
      };
    });
}

function LockedToolState({ requiredPlanLabel }: { requiredPlanLabel: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-background px-5 py-5 dark:border-[#2B3A55] dark:bg-[#0F172A]">
      <div className="flex items-start gap-3">
        <span className="rounded-lg border border-[#CBD5E1] bg-white p-2 text-muted-foreground dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#94A3B8]">
          <Lock className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-semibold text-foreground dark:text-[#E2E8F0]">
            Recurso bloqueado no plano atual
          </p>
          <p className="mt-1 text-sm text-muted-foreground dark:text-[#94A3B8]">
            Esta ferramenta fica disponivel a partir do plano {requiredPlanLabel}.
          </p>
          <Button asChild size="sm" className="mt-3 bg-primary text-primary-foreground hover:bg-primary/95">
            <Link href="/pricing">Fazer upgrade</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
