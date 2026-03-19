import { describe, expect, it } from "vitest";

import { deriveOpportunityIntakeMetadata } from "@/server/services/opportunity/opportunity-intake-metadata";

describe("deriveOpportunityIntakeMetadata", () => {
  it("extracts agency, edital and session date from procurement text", () => {
    const metadata = deriveOpportunityIntakeMetadata({
      editalText: `
        PREFEITURA MUNICIPAL DE PARAUAPEBAS
        PREGAO ELETRONICO N 014/2026
        OBJETO: Registro de precos para aquisicao de notebooks corporativos.
        Abertura da sessao publica: 21/04/2026 as 09:30
      `
    });

    expect(metadata.agency).toContain("Prefeitura Municipal de Parauapebas");
    expect(metadata.editalNumber).toBe("014/2026");
    expect(metadata.sessionDate).toBe("2026-04-21T09:30");
    expect(metadata.caseName).toContain("Participacao -");
  });

  it("keeps explicit manual values when they are provided", () => {
    const metadata = deriveOpportunityIntakeMetadata({
      caseName: "Leitura especial",
      agency: "Tribunal de Justica do Para",
      editalNumber: "PE 77/2026",
      sessionDate: "2026-05-10T14:00",
      editalText: `
        PREFEITURA MUNICIPAL DE PARAUAPEBAS
        PREGAO ELETRONICO N 014/2026
        Abertura da sessao publica: 21/04/2026 as 09:30
      `
    });

    expect(metadata.caseName).toBe("Leitura especial");
    expect(metadata.agency).toBe("Tribunal de Justica do Para");
    expect(metadata.editalNumber).toBe("PE 77/2026");
    expect(metadata.sessionDate).toBe("2026-05-10T14:00");
  });

  it("ignores table-of-contents object entries and prefers the actual object clause", () => {
    const metadata = deriveOpportunityIntakeMetadata({
      editalText: `
        Sumario
        1. DO OBJETO ........................................................................ 3
        2. DA PARTICIPACAO ................................................................. 5

        1. DO OBJETO
        1.1. O objeto da presente licitacao e a contratacao de empresa especializada na prestacao de servicos de instalacao e manutencao de ar condicionado, com fornecimento de materiais necessarios ao funcionamento dos equipamentos.
      `
    });

    expect(metadata.inferredObject?.toLowerCase()).toContain("manutencao de ar condicionado");
    expect(metadata.inferredObject).not.toContain("...");
  });
});
