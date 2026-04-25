import type {
  PriceSourceGroup,
  PricingDecisionStatus,
  PricingJobStatus
} from "@prisma/client";

export type ExtractedItemAttributes = {
  category: string | null;
  brand: string | null;
  model: string | null;
  processor: string | null;
  ram: string | null;
  storage: string | null;
  screenSize: string | null;
  voltage: string | null;
  capacity: string | null;
  speed: string | null;
  interface: string | null;
};

export type NormalizedEditalItemInput = {
  title: string;
  normalizedDescription: string;
  category: string | null;
  catmat: string | null;
  catser: string | null;
  unit: string | null;
  quantity: number | null;
  requiredTerms: string[];
  bannedTerms: string[];
  attributes: ExtractedItemAttributes;
};

export type PricingProviderSearchInput = {
  userId: string;
  analysisId: string;
  editalItemId: string;
  pncpCompraId?: string | null;
  pncpItemId?: string | null;
  query: string;
  normalizedDescription: string;
  catmat?: string | null;
  catser?: string | null;
  unit?: string | null;
  quantity?: number | null;
  extractedAttributes: ExtractedItemAttributes;
  bannedTerms: string[];
  requiredTerms: string[];
};

export type ProviderPriceReference = {
  sourceGroup: PriceSourceGroup;
  sourceType: string;
  title: string;
  normalizedTitle: string;
  priceCents: number;
  seller: string | null;
  url: string | null;
  confidence: number;
  capturedAt: Date;
  metadata?: Record<string, unknown>;
  rawPayload?: unknown;
};

export type ProviderSearchContext = {
  timeoutMs: number;
};

export interface PricingProvider {
  readonly sourceGroup: PriceSourceGroup;
  searchPrices(
    input: PricingProviderSearchInput,
    context: ProviderSearchContext
  ): Promise<ProviderPriceReference[]>;
}

export type PriceMatchEvaluation = {
  score: number;
  accepted: boolean;
  reasons: string[];
};

export type SuggestionGroupStats = {
  sourceGroup: PriceSourceGroup;
  lowestPriceCents: number | null;
  highestPriceCents: number | null;
  averagePriceCents: number | null;
  medianPriceCents: number | null;
  recommendedPriceCents: number | null;
  confidence: number;
  purpose: string;
  limitations: string;
  referencesCount: number;
};

export type CalculatedPricingScenario = {
  sourceGroup: PriceSourceGroup;
  decisionStatus: PricingDecisionStatus;
  confidence: number;
  costBasisCents: number | null;
  referencePriceCents: number | null;
  totalCostCents: number | null;
  minimumViablePriceCents: number | null;
  targetPriceCents: number | null;
  competitivePriceCents: number | null;
  chosenPriceCents: number | null;
  estimatedMarginPercent: number | null;
  summary: string;
  limitations: string;
  metadata: Record<string, unknown>;
};

export type PricingJobSummary = {
  id: string;
  analysisId: string;
  editalItemId: string | null;
  status: PricingJobStatus;
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PriceReferenceView = {
  id: string;
  sourceGroup: PriceSourceGroup;
  sourceType: string;
  title: string;
  priceCents: number;
  seller: string | null;
  url: string | null;
  confidence: number;
  capturedAt: string;
  accepted: boolean;
  score: number | null;
  reasons: string[];
};

export type PriceSuggestionGroupView = {
  id: string;
  sourceGroup: PriceSourceGroup;
  lowestPriceCents: number | null;
  highestPriceCents: number | null;
  averagePriceCents: number | null;
  medianPriceCents: number | null;
  recommendedPriceCents: number | null;
  confidence: number;
  purpose: string | null;
  limitations: string | null;
  referencesCount: number;
};

export type BidPricingScenarioView = {
  id: string;
  sourceGroup: PriceSourceGroup;
  decisionStatus: PricingDecisionStatus;
  confidence: number;
  costBasisCents: number | null;
  referencePriceCents: number | null;
  totalCostCents: number | null;
  minimumViablePriceCents: number | null;
  targetPriceCents: number | null;
  competitivePriceCents: number | null;
  chosenPriceCents: number | null;
  estimatedMarginPercent: number | null;
  summary: string | null;
  limitations: string | null;
};

export type EditalItemPricingView = {
  id: string;
  itemNumber: string | null;
  description: string;
  normalizedDescription: string;
  unit: string | null;
  quantity: number | null;
  referenceUnitPriceCents: number | null;
  referenceTotalPriceCents: number | null;
  suggestionGroups: PriceSuggestionGroupView[];
  scenarios: BidPricingScenarioView[];
};
