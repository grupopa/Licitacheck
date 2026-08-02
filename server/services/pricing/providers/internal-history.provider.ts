import { prisma } from "@/server/infra/database/db";
import { buildNormalizedItemInput } from "@/server/services/pricing/normalization";
import type {
  PricingProvider,
  PricingProviderSearchInput,
  ProviderPriceReference,
  ProviderSearchContext
} from "@/server/services/pricing/types";

export class InternalHistoryProvider implements PricingProvider {
  readonly sourceGroup = "INTERNAL_HISTORY" as const;

  async searchPrices(
    input: PricingProviderSearchInput,
    _context: ProviderSearchContext
  ): Promise<ProviderPriceReference[]> {
    const scenarioCandidates = await prisma.bidPricingScenario.findMany({
      where: {
        userId: input.userId,
        analysisId: {
          not: input.analysisId
        },
        chosenPriceCents: {
          not: null
        }
      },
      include: {
        editalItem: true
      },
      orderBy: {
        updatedAt: "desc"
      },
      take: 40
    });

    const target = buildNormalizedItemInput({
      title: input.query,
      catmat: input.catmat,
      catser: input.catser,
      unit: input.unit,
      quantity: input.quantity
    });

    const results: ProviderPriceReference[] = [];

    for (const scenario of scenarioCandidates) {
        const comparison = buildNormalizedItemInput({
          title: scenario.editalItem.description,
          catmat: scenario.editalItem.catmat,
          catser: scenario.editalItem.catser,
          unit: scenario.editalItem.unit,
          quantity: scenario.editalItem.quantity
        });
        const overlap = target.requiredTerms.filter((term) =>
          comparison.requiredTerms.includes(term)
        ).length;

        if (overlap < 2) {
          continue;
        }

        results.push({
          sourceGroup: this.sourceGroup,
          sourceType: "USER_HISTORY",
          title: scenario.editalItem.description,
          normalizedTitle: comparison.normalizedDescription,
          priceCents: scenario.chosenPriceCents ?? 0,
          seller: "Histórico interno",
          url: `/opportunities/${scenario.analysisId}`,
          confidence: Math.min(0.88, 0.42 + overlap * 0.08),
          capturedAt: scenario.updatedAt,
          metadata: {
            sourceAnalysisId: scenario.analysisId,
            sourceDecision: scenario.decisionStatus,
            overlap
          },
          rawPayload: {
            scenarioId: scenario.id
          }
        });
    }

    return results;
  }
}
