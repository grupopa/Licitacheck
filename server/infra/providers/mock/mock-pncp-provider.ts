import type {
  CompanyProfileResult,
  PncpProvider,
  PublicSourceResult
} from "@/server/infra/providers/interfaces/procurement-providers";
import { getMockProviderRecord } from "@/server/infra/providers/mock/shared";

export class MockPncpProvider implements PncpProvider {
  async getCompanyProfile(cnpj: string): Promise<CompanyProfileResult | null> {
    const record = getMockProviderRecord(cnpj);

    return record
      ? {
          cnpj: record.cnpj,
          companyName: record.companyName,
          tradeName: record.tradeName,
          legalNature: record.legalNature,
          primaryActivity: record.primaryActivity,
          registrationStatus: record.registrationStatus,
          address: record.address,
          riskSummary: record.riskSummary,
          redFlags: record.redFlags
        }
      : null;
  }

  async getCompanyHistory(cnpj: string): Promise<PublicSourceResult> {
    const record = getMockProviderRecord(cnpj);

    if (!record) {
      return {
        source: "PNCP",
        status: "NOT_FOUND",
        summary: "Nenhum histórico encontrado na simulação local do PNCP.",
        findings: ["Simulação local sem registros para o CNPJ informado."],
        details: { contracts: 0 }
      };
    }

    return record.publicSourceChecks.find((item) => item.source === "PNCP")!;
  }
}
