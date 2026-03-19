import { describe, expect, it } from "vitest";

import { opportunityAssessmentService } from "@/server/services/opportunity/opportunity-assessment-service";

describe("opportunityAssessmentService", () => {
  it("extracts procurement object, items, clarification and impugnation cues", async () => {
    const result = await opportunityAssessmentService.assess({
      editalText: `
        OBJETO: Aquisição de notebooks corporativos para atendimento das unidades administrativas.
        Será aceita apenas a marca XPT sem menção expressa a equivalente.
        Atestado de capacidade técnica correspondente a 50% do objeto.
      `,
      termText: `
        Item 1 - Notebook corporativo, quantidade 20 unidades.
        Prazo de entrega em até 7 dias.
      `,
      requirements: [
        {
          id: "req-1",
          analysisId: "analysis-1",
          category: "QUALIFICACAO_TECNICA",
          title: "Atestado de capacidade técnica",
          description: "Comprovar fornecimento anterior compatível.",
          sourceSection: "8.4",
          sourceExcerpt: "Atestado correspondente a 50% do objeto.",
          isRequired: true,
          confidence: 0.9,
          manualEdited: false,
          status: "DETECTED",
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ]
    });

    expect(result.procurementObject).toContain("notebooks corporativos");
    expect(result.items[0]?.itemLabel).toContain("Notebook corporativo");
    expect(result.items[0]?.quantity).toBe(20);
    expect(result.clarificationPoints.length).toBeGreaterThan(0);
    expect(result.impugnationPoints.length).toBeGreaterThan(0);
    expect(result.requiredDocumentHighlights).toContain("Atestado de capacidade técnica");
  });
});
