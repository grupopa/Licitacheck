import type { OpportunityProviderRegistry } from "@/server/providers/interfaces/opportunity-providers";
import { MockOpportunityIntelligenceProvider } from "@/server/providers/mock/mock-opportunity-intelligence-provider";

type OpportunityRegistryOverrides = Partial<OpportunityProviderRegistry>;

export function createOpportunityProviderRegistry(
  overrides: OpportunityRegistryOverrides = {}
): OpportunityProviderRegistry {
  return {
    opportunityIntelligenceProvider:
      overrides.opportunityIntelligenceProvider ??
      new MockOpportunityIntelligenceProvider()
  };
}

export const opportunityProviderRegistry = createOpportunityProviderRegistry();
