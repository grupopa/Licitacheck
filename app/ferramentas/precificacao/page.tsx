import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import { ToolPricingCalculator } from "@/components/opportunities/tool-pricing-calculator";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { getToolSuiteFeatureRequirement, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";
import { listOpportunityAnalyses } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

export default async function PricingToolPage({
  searchParams
}: {
  searchParams?: Promise<{ analysisId?: string }>;
}) {
  const user = await requireCurrentUser();
  const resolvedSearchParams = await searchParams;
  const planKey = normalizeAppPlanKey(user.subscription.plan.key);
  const requirement = getToolSuiteFeatureRequirement(planKey, "PRICING_AUTOMATION");
  const analyses = await listOpportunityAnalyses(user.id).catch(() => []);
  const opportunityOptions = analyses.map((analysis) => ({
    analysisId: analysis.id,
    caseName: analysis.caseName,
    agency: analysis.agency,
    estimatedTotalValueCents: analysis.opportunityAssessment?.estimatedTotalValueCents ?? null
  }));

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      <WorkspaceHeader
        eyebrow="Ferramentas"
        title="Precificacao automatica"
        description="Modulo dedicado para montar preco com margem protegida e referencia comercial."
        actions={
          <Button
            asChild
            variant="outline"
            className="border-[#E5E7EB] dark:border-[#2B3A55] dark:bg-[#0F172A] dark:text-[#E2E8F0] dark:hover:bg-[#111C31]"
          >
            <Link href={"/ferramentas" as Route} className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar para ferramentas
            </Link>
          </Button>
        }
      />

      {requirement.allowed ? (
        <ToolPricingCalculator
          references={opportunityOptions}
          initialAnalysisId={resolvedSearchParams?.analysisId}
        />
      ) : (
        <LockedToolState requiredPlanLabel={requirement.requiredPlanLabel} />
      )}
    </WorkspacePage>
  );
}

function LockedToolState({ requiredPlanLabel }: { requiredPlanLabel: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-5 py-5 dark:border-[#2B3A55] dark:bg-[#0F172A]">
      <div className="flex items-start gap-3">
        <span className="rounded-lg border border-[#CBD5E1] bg-white p-2 text-[#64748B] dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#94A3B8]">
          <Lock className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
            Recurso bloqueado no plano atual
          </p>
          <p className="mt-1 text-sm text-[#475467] dark:text-[#94A3B8]">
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
