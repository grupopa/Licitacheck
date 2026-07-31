import { providerRecords } from "@/server/data/mock-data";
import { createGeneratedMockProviderRecord } from "@/server/infra/providers/mock/generated-provider-record";

export function getMockProviderRecord(cnpj: string) {
  const normalized = cnpj.replace(/\D/g, "");

  if (normalized.length !== 14) {
    return undefined;
  }

  return providerRecords[normalized] ?? createGeneratedMockProviderRecord(normalized);
}
