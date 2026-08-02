import type {
  CeisCnepProvider,
  PublicSourceResult
} from "@/server/infra/providers/interfaces/procurement-providers";
import { getMockProviderRecord } from "@/server/infra/providers/mock/shared";

export class MockCeisCnepProvider implements CeisCnepProvider {
  async getSanctions(cnpj: string): Promise<PublicSourceResult> {
    const record = getMockProviderRecord(cnpj);

    if (!record) {
      return {
        source: "CEIS_CNEP",
        status: "MANUAL_REVIEW",
        summary:
          "Integração oficial CEIS/CNEP não configurada. Exibindo simulação local sem registros.",
        findings: [
          "A consulta oficial do Portal da Transparência requer token de acesso.",
          "Enquanto isso, o sistema permanece em simulação local para este CNPJ."
        ],
        details: { activeRestrictions: false, fallback: "local-simulation" }
      };
    }

    return record.publicSourceChecks.find((item) => item.source === "CEIS_CNEP")!;
  }
}
