import { describe, expect, it } from "vitest";

import { mapTcuResponseToPublicSource } from "@/server/infra/providers/real/real-tcu-provider";

describe("mapTcuResponseToPublicSource", () => {
  it("maps NADA_CONSTA to clear", () => {
    const result = mapTcuResponseToPublicSource({
      razaoSocial: "Empresa Exemplo Ltda",
      cnpj: "12.345.678/0001-99",
      seCnpjEncontradoNaBaseTcu: true,
      certidoes: [
        {
          emissor: "TCU",
          descricao: "Licitantes Inidôneos",
          situacao: "NADA_CONSTA",
          dataHoraEmissao: "18/03/2026 15:10",
          linkConsultaManual: "https://contas.tcu.gov.br/ords/f?p=INABILITADO:INIDONEOS"
        }
      ]
    });

    expect(result.status).toBe("CLEAR");
    expect(result.summary).toContain("sem ocorrência");
    expect(result.findings[0]).toContain("NADA_CONSTA");
  });

  it("maps returned occurrences to alert", () => {
    const result = mapTcuResponseToPublicSource({
      razaoSocial: "Empresa Exemplo Ltda",
      cnpj: "12.345.678/0001-99",
      seCnpjEncontradoNaBaseTcu: true,
      certidoes: [
        {
          emissor: "TCU",
          descricao: "Licitantes Inidôneos",
          situacao: "CONSTA",
          observacao: "Há registro para conferência.",
          dataHoraEmissao: "18/03/2026 15:10"
        }
      ]
    });

    expect(result.status).toBe("ALERT");
    expect(result.summary).toContain("ocorrência");
    expect(result.findings.join(" ")).toContain("Há registro para conferência");
  });

  it("returns not found when CNPJ is not found in the TCU base", () => {
    const result = mapTcuResponseToPublicSource({
      cnpj: "12.345.678/0001-99",
      seCnpjEncontradoNaBaseTcu: false,
      certidoes: []
    });

    expect(result.status).toBe("NOT_FOUND");
    expect(result.summary).toContain("não foi localizado");
  });
});
