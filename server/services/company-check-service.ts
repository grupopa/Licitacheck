import { formatCnpj, maskCnpj, normalizeCnpj } from "@/lib/cnpj";
import { logger } from "@/server/infra/logging/logger";
import type {
  CompanyProfileResult,
  ProcurementProviderRegistry
} from "@/server/infra/providers/interfaces/procurement-providers";
import { getMockProviderRecord } from "@/server/infra/providers/mock/shared";
import {
  createProcurementProviderRegistry,
  type ProcurementProviderFactoryInput
} from "@/server/infra/providers/provider-registry";

export class CompanyCheckService {
  private providers: ProcurementProviderRegistry;
  private serviceLogger = logger.child({
    scope: "company-check-service"
  });

  constructor(dependencies: ProcurementProviderFactoryInput = {}) {
    this.providers = createProcurementProviderRegistry(dependencies);
  }

  async run(cnpj: string) {
    const normalized = normalizeCnpj(cnpj);
    const fallbackRecord = getMockProviderRecord(normalized);
    this.serviceLogger.info("Running company check.", {
      cnpj: maskCnpj(normalized)
    });

    const [pncpProfile, pncp, ceisCnep, tcu, sicaf] = await Promise.all([
      this.providers.pncpProvider.getCompanyProfile(normalized),
      this.providers.pncpProvider.getCompanyHistory(normalized),
      this.providers.ceisCnepProvider.getSanctions(normalized),
      this.providers.tcuProvider.getRestrictions(normalized),
      this.providers.sicafProvider.getRegistrationStatus(normalized)
    ]);

    const profile: CompanyProfileResult =
      pncpProfile ??
      (fallbackRecord
        ? {
            cnpj: fallbackRecord.cnpj,
            companyName: fallbackRecord.companyName,
            tradeName: fallbackRecord.tradeName,
            legalNature: fallbackRecord.legalNature,
            primaryActivity: fallbackRecord.primaryActivity,
            registrationStatus: fallbackRecord.registrationStatus,
            address: fallbackRecord.address,
            riskSummary: fallbackRecord.riskSummary,
            redFlags: fallbackRecord.redFlags
          }
        : {
            cnpj: formatCnpj(normalized),
            companyName: "Empresa não localizada",
            legalNature: "Não informado",
            primaryActivity: "Não informado",
            registrationStatus: "Não localizada",
            address: "Não informado",
            riskSummary:
              "Nenhum dado estruturado foi localizado para o CNPJ informado. Recomenda-se validação manual em fontes oficiais.",
            redFlags: [
              "Nenhum dado estruturado foi localizado automaticamente para o CNPJ informado."
            ]
          });

    return {
      profile,
      publicSources: [pncp, ceisCnep, tcu, sicaf],
      redFlagsSummary: [
        ...profile.redFlags,
        ...[pncp, ceisCnep, tcu, sicaf]
          .filter((item) => item.status !== "CLEAR" && item.status !== "NOT_FOUND")
          .map((item) => item.summary)
      ]
    };
  }
}

export const companyCheckService = new CompanyCheckService();
