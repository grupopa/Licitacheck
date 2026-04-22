import { describe, expect, it } from "vitest";

import {
  deriveOpportunityIntakeMetadata,
  mergeOpportunityMetadataWithExisting
} from "@/server/services/opportunity/opportunity-intake-metadata";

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

  it("does not infer proposal start as session date", () => {
    const metadata = deriveOpportunityIntakeMetadata({
      editalText: `
        PREFEITURA MUNICIPAL DE SANTOS
        PREGAO ELETRONICO N 012/2026
        Inicio de recebimento de propostas: 22/04/2026 as 05:00
        Fim de recebimento de propostas: 23/04/2026 as 23:59
        Abertura da sessao publica: 24/04/2026 as 09:00
      `
    });

    expect(metadata.sessionDate).toBe("2026-04-24T09:00");
    expect(metadata.sessionDate).not.toBe("2026-04-22T05:00");
  });

  it("does not use proposal dates as session when session date is absent", () => {
    const metadata = deriveOpportunityIntakeMetadata({
      editalText: `
        PREGAO ELETRONICO N 013/2026
        Inicio de recebimento de propostas: 22/04/2026 as 05:00
        Data limite para envio de propostas: 23/04/2026 as 18:00
      `
    });

    expect(metadata.inferredSessionDate).toBeNull();
    expect(metadata.sessionDate).not.toBe("2026-04-22T05:00");
    expect(metadata.sessionDate).not.toBe("2026-04-23T18:00");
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

  it("refreshes weak derived metadata during rerun when the source text is stronger", () => {
    const merged = mergeOpportunityMetadataWithExisting({
      caseName: "Participacao - .................................. 3",
      agency: "Orgao em identificacao",
      editalNumber: "Em identificacao",
      sessionDate: new Date("2026-03-20T19:18:00"),
      editalText: `
        PREFEITURA MUNICIPAL DE SANTOS
        PREGAO ELETRONICO N 009/2026
        1. DO OBJETO
        1.1. O objeto da presente licitacao e a contratacao de empresa especializada na prestacao de servicos de instalacao e manutencao de ar condicionado.
        Sessao publica: 28/03/2026 as 09:00
      `,
      fileNames: ["EDITAL PE 009-2026.pdf"]
    });

    expect(merged.caseName.toLowerCase()).toContain("manutencao de ar condicionado");
    expect(merged.agency).toBe("Prefeitura Municipal de Santos");
    expect(merged.editalNumber).toBe("009/2026");
    expect(merged.sessionDate.getFullYear()).toBe(2026);
    expect(merged.sessionDate.getMonth()).toBe(2);
    expect(merged.sessionDate.getDate()).toBe(28);
    expect(merged.sessionDate.getHours()).toBe(9);
    expect(merged.sessionDate.getMinutes()).toBe(0);
  });

  it("preserves manual-looking metadata when it is already specific", () => {
    const merged = mergeOpportunityMetadataWithExisting({
      caseName: "Participacao Santos - climatizacao escolas",
      agency: "Prefeitura Municipal de Santos",
      editalNumber: "PE 009/2026",
      sessionDate: new Date("2026-03-28T09:00:00"),
      editalText: `
        PREFEITURA MUNICIPAL DE SANTOS
        PREGAO ELETRONICO N 009/2026
        1. DO OBJETO
        1.1. O objeto da presente licitacao e a contratacao de empresa especializada na prestacao de servicos de instalacao e manutencao de ar condicionado.
      `,
      fileNames: ["EDITAL PE 009-2026.pdf"]
    });

    expect(merged.caseName).toBe("Participacao Santos - climatizacao escolas");
    expect(merged.agency).toBe("Prefeitura Municipal de Santos");
    expect(merged.editalNumber).toBe("PE 009/2026");
  });
});
