import type {
  PublicSourceResult,
  TcuProvider
} from "@/server/infra/providers/interfaces/procurement-providers";
import { getMockProviderRecord } from "@/server/infra/providers/mock/shared";

export class MockTcuProvider implements TcuProvider {
  async getRestrictions(cnpj: string): Promise<PublicSourceResult> {
    const record = getMockProviderRecord(cnpj);

    if (!record) {
      return {
        source: "TCU",
        status: "MANUAL_REVIEW",
        summary:
          "A verificação do TCU está disponível em modo assistido, com consulta manual no portal oficial.",
        findings: [
          "Abra a consulta consolidada ou a certidão do TCU no portal oficial.",
          "Depois da diligência manual, anexe a evidência ao caso para registro interno."
        ],
        details: { active: false, mode: "assisted-official" }
      };
    }

    return record.publicSourceChecks.find((item) => item.source === "TCU")!;
  }
}
