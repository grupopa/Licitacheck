import type { OpportunityCompetitionLevel } from "@prisma/client";

export type OpportunityItemInput = {
  title: string;
  normalizedTitle: string;
  quantity: number | null;
  unit: string | null;
  keywords: string[];
};

export type PricingInsightResult = {
  itemTitle: string;
  familyKey: string;
  familyLabel: string;
  competitionLevel: OpportunityCompetitionLevel;
  averagePublishedSuppliers: number | null;
  averageUnitPriceCents: number | null;
  priceRangeMinCents: number | null;
  priceRangeMaxCents: number | null;
  estimatedTotalPriceCents: number | null;
  referenceCount: number;
  matchedItemLabel: string | null;
  lastReferenceDate: string | null;
  officialSourceUrl: string | null;
  recentReferences: string[];
  summary: string;
  confidence: number;
  source: "mock_catalog" | "pncp_api";
};

export interface OpportunityIntelligenceProvider {
  lookupMarketData(input: {
    procurementObject: string;
    items: OpportunityItemInput[];
  }): Promise<PricingInsightResult[]>;
}

export type OpportunityProviderRegistry = {
  opportunityIntelligenceProvider: OpportunityIntelligenceProvider;
};
