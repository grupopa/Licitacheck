import type { OpportunityCompetitionLevel } from "@prisma/client";

export type OpportunityItemInput = {
  title: string;
  normalizedTitle: string;
  quantity: number | null;
  unit: string | null;
  keywords: string[];
};

export type OpportunityStructuredItem = {
  itemKind: "ITEM" | "LOTE" | "GRUPO" | "TRECHO";
  itemCode: string | null;
  itemDescription: string;
  quantity: number | null;
  unit: string | null;
  confidence: number;
  notes: string[];
  source: "DOCUMENT_TEXT" | "PNCP_STRUCTURED";
  sourceReference: string | null;
};

export type PricingInsightResult = {
  itemTitle: string;
  familyKey: string;
  familyLabel: string;
  familyAliases: string[];
  familyConfidence: number;
  competitionLevel: OpportunityCompetitionLevel;
  averagePublishedSuppliers: number | null;
  averageUnitPriceCents: number | null;
  priceRangeMinCents: number | null;
  priceRangeMaxCents: number | null;
  estimatedTotalPriceCents: number | null;
  referenceCount: number;
  homologatedReferenceCount: number;
  ataReferenceCount: number;
  contractReferenceCount: number;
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

export interface OpportunityStructuredItemsProvider {
  lookupStructuredItems(input: {
    editalText: string;
    termText: string;
    procurementObject: string;
  }): Promise<OpportunityStructuredItem[]>;
}

export type OpportunityProviderRegistry = {
  opportunityIntelligenceProvider: OpportunityIntelligenceProvider;
  opportunityStructuredItemsProvider: OpportunityStructuredItemsProvider;
};
