import { describe, expect, it } from "vitest";

import type { OpportunityProviderRegistry } from "@/server/providers/interfaces/opportunity-providers";
import { OpportunityAssessmentService } from "@/server/services/opportunity/opportunity-assessment-service";

function createService(overrides?: Partial<OpportunityProviderRegistry>) {
  return new OpportunityAssessmentService({
    opportunityIntelligenceProvider: {
      async lookupMarketData({ items }) {
        return items.map((item) => ({
          itemTitle: item.title,
          familyKey: "pncp_notebooks",
          familyLabel: "Histórico real PNCP",
          competitionLevel: "HIGH",
          averagePublishedSuppliers: 4.5,
          averageUnitPriceCents: 325000,
          priceRangeMinCents: 301000,
          priceRangeMaxCents: 348000,
          estimatedTotalPriceCents: item.quantity ? item.quantity * 325000 : null,
          referenceCount: 4,
          matchedItemLabel: "Notebook corporativo tipo II",
          lastReferenceDate: "18/03/2026",
          officialSourceUrl: "https://pncp.gov.br/app/editais/123/2026/1",
          recentReferences: [
            "18/03/2026 • Órgão A • Notebook corporativo tipo II • preço unitário R$ 3.250,00"
          ],
          summary:
            "Leitura real do PNCP baseada em 4 referências aderentes ao item, com faixa unitária recente e pressão competitiva relevante.",
          confidence: 0.88,
          source: "pncp_api"
        }));
      }
    },
    ...overrides
  });
}

describe("OpportunityAssessmentService", () => {
  it("extracts procurement object, lot blocks and quantity lines from edital text", async () => {
    const service = createService();
    const result = await service.assess({
      editalText: `
        OBJETO: Registro de preços para aquisição de notebooks corporativos e licenças de segurança.
        Será aceita apenas a marca XPT sem menção expressa a equivalente.
        Atestado de capacidade técnica correspondente a 50% do objeto.
      `,
      termText: `
        LOTE 1 - NOTEBOOK CORPORATIVO TIPO II
        Equipamento com SSD e memória RAM mínima de 16 GB.
        Quantidade estimada: 25 unidades.

        Item 2 - Licença de antivírus corporativo com console centralizada.
        Quantidade: 25 licenças.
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

    expect(result.procurementObject).toContain("aquisição de notebooks");
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.itemLabel.toLowerCase()).toContain("lote 1");
    expect(result.items[0]?.quantity).toBe(25);
    expect(result.items[1]?.unit).toContain("licen");
    expect(result.clarificationPoints.length).toBeGreaterThan(0);
    expect(result.impugnationPoints.length).toBeGreaterThan(0);
    expect(result.requiredDocumentHighlights).toContain("Atestado de capacidade técnica");
  });

  it("builds an executive competition summary using real PNCP samples", async () => {
    const service = createService();
    const result = await service.assess({
      editalText: `
        Objeto da contratação: aquisição de notebooks corporativos.
      `,
      termText: `
        Item 1 - Notebook corporativo.
        Quantidade: 10 unidades.
      `,
      requirements: []
    });

    expect(result.competitionLevel).toBe("HIGH");
    expect(result.competitionSummary).toContain("PNCP");
    expect(result.summary).toContain("amostras reais recentes do PNCP");
    expect(result.strategyActions.some((item) => item.includes("PNCP"))).toBe(true);
  });
});
