import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import {
  ToolPricingCalculator,
  type PricingInsightOption,
  type PricingReferenceItem
} from "@/components/opportunities/tool-pricing-calculator";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { Button } from "@/components/ui/button";
import { getToolSuiteFeatureRequirement, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/server/domain/bidding/resolve-bidding-identity";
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
    pricingPositioningSummary: analysis.opportunityAssessment?.pricingPositioningSummary ?? null,
    marketSourceSummary: analysis.opportunityAssessment?.marketSourceSummary ?? null,
    commercialRecommendation: analysis.opportunityAssessment?.commercialRecommendation ?? null,
    items: readOpportunityItems(analysis.opportunityAssessment?.itemsSnapshot),
    pricingInsights: readPricingInsights(analysis.opportunityAssessment?.pricingInsights)
    };
  });

  return (
    <WorkspacePage className="max-w-[1760px] 2xl:max-w-[1880px]">
      <Breadcrumb
        items={[
          { label: "Ferramentas", href: "/ferramentas" },
          { label: "Precificação automática" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Ferramentas"
        title="Precificação automática"
        description="Módulo dedicado para transformar sinais do Radar e da análise em preço defensável."
        actions={
          <Button
            asChild
            variant="outline"
            className="border-border"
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

function readStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function readOpportunityItems(value: unknown): PricingReferenceItem[] {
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
        unit: typeof record.unit === "string" ? record.unit : null
      };
    });
}

function readPricingInsights(value: unknown): PricingInsightOption[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((item) => item && typeof item === "object")
    .map((item, index) => {
      const record = item as Record<string, unknown>;
      const competitionLevel =
        record.competitionLevel === "LOW" ||
        record.competitionLevel === "MEDIUM" ||
        record.competitionLevel === "HIGH" ||
        record.competitionLevel === "MANUAL_REVIEW"
          ? record.competitionLevel
          : "MANUAL_REVIEW";
      const source = record.source === "pncp_api" ? "pncp_api" : "mock_catalog";

      return {
        id: `${typeof record.familyKey === "string" ? record.familyKey : "insight"}-${index}`,
        itemTitle: typeof record.itemTitle === "string" ? record.itemTitle : `Referencia ${index + 1}`,
        familyLabel:
          typeof record.familyLabel === "string"
            ? record.familyLabel
            : "Referência manual necessária",
        competitionLevel,
        averageUnitPriceCents:
          typeof record.averageUnitPriceCents === "number" ? record.averageUnitPriceCents : null,
        priceRangeMinCents:
          typeof record.priceRangeMinCents === "number" ? record.priceRangeMinCents : null,
        priceRangeMaxCents:
          typeof record.priceRangeMaxCents === "number" ? record.priceRangeMaxCents : null,
        estimatedTotalPriceCents:
          typeof record.estimatedTotalPriceCents === "number"
            ? record.estimatedTotalPriceCents
            : null,
        referenceCount: typeof record.referenceCount === "number" ? record.referenceCount : 0,
        homologatedReferenceCount:
          typeof record.homologatedReferenceCount === "number"
            ? record.homologatedReferenceCount
            : 0,
        ataReferenceCount:
          typeof record.ataReferenceCount === "number" ? record.ataReferenceCount : 0,
        contractReferenceCount:
          typeof record.contractReferenceCount === "number" ? record.contractReferenceCount : 0,
        recentReferences: readStringArray(record.recentReferences),
        summary: typeof record.summary === "string" ? record.summary : "",
        confidence: typeof record.confidence === "number" ? record.confidence : 0,
        source
      };
    });
}

function LockedToolState({ requiredPlanLabel }: { requiredPlanLabel: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-muted px-5 py-5">
      <div className="flex items-start gap-3">
        <span className="rounded-lg border border-border bg-background p-2 text-muted-foreground">
          <Lock className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-semibold text-foreground">
            Recurso bloqueado no plano atual
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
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
