import type {
  OpportunityStructuredItem,
  OpportunityStructuredItemsProvider
} from "@/server/providers/interfaces/opportunity-providers";

export class MockOpportunityStructuredItemsProvider
  implements OpportunityStructuredItemsProvider
{
  async lookupStructuredItems(): Promise<OpportunityStructuredItem[]> {
    return [];
  }
}
