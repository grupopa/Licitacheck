import type {
  PublicSourceResult,
  SicafProvider
} from "@/server/infra/providers/interfaces/procurement-providers";
import { getMockProviderRecord } from "@/server/infra/providers/mock/shared";

export class MockSicafProvider implements SicafProvider {
  async getRegistrationStatus(cnpj: string): Promise<PublicSourceResult> {
    const record = getMockProviderRecord(cnpj);

    if (!record) {
      return {
        source: "SICAF",
        status: "MANUAL_REVIEW",
        summary:
          "A verificação do SICAF está disponível em modo assistido, com consulta manual no portal oficial.",
        findings: [
          "Use as consultas públicas de CRC e restrição para contratar diretamente no SICAF.",
          "Após a diligência manual, anexe a evidência ao caso para documentação da análise."
        ],
        details: { cadastralStatus: "Revisão manual", mode: "assisted-official" }
      };
    }

    return record.publicSourceChecks.find((item) => item.source === "SICAF")!;
  }
}
