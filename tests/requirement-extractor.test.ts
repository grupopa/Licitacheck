import { describe, expect, it } from "vitest";

import { extractRequirementsFromText } from "@/server/services/extraction/requirement-extractor";

describe("extractRequirementsFromText", () => {
  it("extracts common Portuguese procurement requirements with section context", () => {
    const results = extractRequirementsFromText(`
      8.2 Habilitação jurídica
      8.2.1 Deverá ser apresentado contrato social consolidado ou estatuto em vigor.
      8.2.2 Regularidade fiscal e trabalhista
      8.2.2.1 Prova de regularidade perante a Receita Federal e PGFN.
      8.2.2.2 Certificado de regularidade do FGTS válido na data da sessão pública.
      8.2.2.3 Certidão negativa de débitos trabalhistas - CNDT.
      8.2.5 Declarações
      8.2.5.1 Declaração de inexistência de fato impeditivo para participação.
    `);

    expect(results.map((item) => item.title)).toEqual(
      expect.arrayContaining([
        "Contrato social ou ato constitutivo atualizado",
        "Certidão conjunta de débitos federais",
        "Certificado de regularidade do FGTS",
        "Certidão negativa de débitos trabalhistas",
        "Declaração de inexistência de fato impeditivo"
      ])
    );

    expect(
      results.find((item) => item.title === "Certificado de regularidade do FGTS")
        ?.sourceSection
    ).toBe("8.2.2.2");
  });

  it("returns a manual-review fallback when no specific heuristic is matched", () => {
    const results = extractRequirementsFromText(
      "Texto livre do edital sem requisitos padronizados identificáveis."
    );

    expect(results).toHaveLength(1);
    expect(results[0].category).toBe("OUTROS");
    expect(results[0].confidence).toBeLessThan(0.5);
  });

  it("extracts requirements from PDF-style text with preserved line breaks", () => {
    const results = extractRequirementsFromText(`
      8.4 Regularidade fiscal e trabalhista

      8.4.1 Prova de regularidade perante a Receita Federal e a PGFN.
      8.4.2 Certificado de regularidade do FGTS válido na data da sessão pública.

      8.5 Qualificação técnica
      8.5.1 Apresentar atestado de capacidade técnica emitido por pessoa jurídica.
    `);

    expect(results.map((item) => item.title)).toEqual(
      expect.arrayContaining([
        "Certidão conjunta de débitos federais",
        "Certificado de regularidade do FGTS",
        "Atestado de capacidade técnica"
      ])
    );
  });
});
