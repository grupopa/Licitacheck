import { serverEnv } from "@/server/config/env";
import type { OpportunityProviderRegistry } from "@/server/providers/interfaces/opportunity-providers";
import { MockOpportunityIntelligenceProvider } from "@/server/providers/mock/mock-opportunity-intelligence-provider";
import { RealOpportunityIntelligenceProvider } from "@/server/providers/real/real-opportunity-intelligence-provider";

type OpportunityRegistryOverrides = Partial<OpportunityProviderRegistry>;

export function createOpportunityProviderRegistry(
  overrides: OpportunityRegistryOverrides = {}
): OpportunityProviderRegistry {
  const fallbackProvider = new MockOpportunityIntelligenceProvider();

  return {
    opportunityIntelligenceProvider:
      overrides.opportunityIntelligenceProvider ??
      (serverEnv.REAL_PNCP_PROVIDER_ENABLED
        ? new RealOpportunityIntelligenceProvider({
            fallbackProvider
          })
        : fallbackProvider)
  };
}

export const opportunityProviderRegistry = createOpportunityProviderRegistry();
