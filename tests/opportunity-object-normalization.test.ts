import { describe, expect, it } from "vitest";

import { normalizeOpportunityObject } from "@/lib/opportunity-object";

describe("normalizeOpportunityObject", () => {
  it("removes procurement codes used as object prefixes", () => {
    expect(normalizeOpportunityObject("024 - Contratação de empresa especializada para prestação de serviços.")).toMatchObject({
      clean: "Contratação de empresa especializada para prestação de serviços.",
      removedPrefix: "024 -"
    });

    expect(normalizeOpportunityObject("001/2026 - Aquisição de notebooks, monitores e acessórios de informática.").clean).toBe(
      "Aquisição de notebooks, monitores e acessórios de informática."
    );

    expect(
      normalizeOpportunityObject("Pregão Eletrônico nº 024/2026 - Contratação de empresa especializada para prestação de serviços.").clean
    ).toBe("Contratação de empresa especializada para prestação de serviços.");

    expect(normalizeOpportunityObject("PE 024/2026 - Contratação de solução informatizada.").clean).toBe(
      "Contratação de solução informatizada."
    );

    expect(normalizeOpportunityObject("Processo nº 024/2026 - Locação de veículos.").clean).toBe(
      "Locação de veículos."
    );
  });

  it("preserves numbers that are part of the real object", () => {
    expect(normalizeOpportunityObject("Aquisição de 24 notebooks").clean).toBe("Aquisição de 24 notebooks");
    expect(normalizeOpportunityObject("Fornecimento de 10 scanners").clean).toBe("Fornecimento de 10 scanners");
    expect(normalizeOpportunityObject("Locação de 2 veículos").clean).toBe("Locação de 2 veículos");
    expect(normalizeOpportunityObject("Serviço de internet 500 Mbps").clean).toBe("Serviço de internet 500 Mbps");
    expect(normalizeOpportunityObject("Câmeras IP 4MP").clean).toBe("Câmeras IP 4MP");
    expect(normalizeOpportunityObject("Monitor 24 polegadas").clean).toBe("Monitor 24 polegadas");
    expect(normalizeOpportunityObject("Licença de software para 100 usuários").clean).toBe(
      "Licença de software para 100 usuários"
    );
  });

  it("builds concise summaries without inventing beyond the object", () => {
    const normalized = normalizeOpportunityObject(
      "024 - Contratação de empresa especializada para fornecimento de solução informatizada integrada de gestão pública municipal, em ambiente web, no modelo de licenciamento por cessão de uso (Software as a Service - SaaS), compreendendo implantação, parametrização, conversão de dados, treinamento de usuários, suporte técnico, manutenção corretiva, evolutiva e legal."
    );

    expect(normalized.summary).toBe(
      "Software SaaS de gestão pública municipal, com implantação, migração de dados, treinamento, suporte e manutenção."
    );
    expect(normalized.category).toBe("Tecnologia da informação");
    expect(normalized.subtype).toBe("Software SaaS de gestão pública");
  });
});
