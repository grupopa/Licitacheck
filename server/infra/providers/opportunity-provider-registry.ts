import { serverEnv } from "@/server/config/env";
import type { OpportunityProviderRegistry } from "@/server/infra/providers/interfaces/opportunity-providers";
import { MockOpportunityIntelligenceProvider } from "@/server/infra/providers/mock/mock-opportunity-intelligence-provider";
import { MockOpportunityStructuredItemsProvider } from "@/server/infra/providers/mock/mock-opportunity-structured-items-provider";
import { RealOpportunityIntelligenceProvider } from "@/server/infra/providers/real/real-opportunity-intelligence-provider";
import { RealOpportunityStructuredItemsProvider } from "@/server/infra/providers/real/real-opportunity-structured-items-provider";

type OpportunityRegistryOverrides = Partial<OpportunityProviderRegistry>;

export function createOpportunityProviderRegistry(
  overrides: OpportunityRegistryOverrides = {}
): OpportunityProviderRegistry {
  const fallbackProvider = new MockOpportunityIntelligenceProvider();
  const fallbackStructuredItemsProvider = new MockOpportunityStructuredItemsProvider();

  return {
    opportunityIntelligenceProvider:
      overrides.opportunityIntelligenceProvider ??
      (serverEnv.REAL_PNCP_PROVIDER_ENABLED
        ? new RealOpportunityIntelligenceProvider({
            fallbackProvider
          })
        : fallbackProvider),
    opportunityStructuredItemsProvider:
      overrides.opportunityStructuredItemsProvider ??
      (serverEnv.REAL_PNCP_PROVIDER_ENABLED
        ? new RealOpportunityStructuredItemsProvider()
        : fallbackStructuredItemsProvider)
  };
}

export const opportunityProviderRegistry = createOpportunityProviderRegistry();
