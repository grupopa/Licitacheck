import { describe, expect, it } from "vitest";

import type { OpportunityProviderRegistry } from "@/server/infra/providers/interfaces/opportunity-providers";
import { OpportunityAssessmentService } from "@/server/services/opportunity/opportunity-assessment-service";

function createService(overrides?: Partial<OpportunityProviderRegistry>) {
  return new OpportunityAssessmentService({
    opportunityStructuredItemsProvider: {
      async lookupStructuredItems() {
        return [];
      }
    },
    opportunityIntelligenceProvider: {
      async lookupMarketData({ items }) {
        return items.map((item) => ({
          itemTitle: item.title,
          familyKey: "notebooks_e_computadores",
          familyLabel: "Notebooks e computadores corporativos",
          familyAliases: ["hardware de escritorio"],
          familyConfidence: 0.9,
          competitionLevel: "HIGH",
          averagePublishedSuppliers: 4.5,
          averageUnitPriceCents: 325000,
          priceRangeMinCents: 301000,
          priceRangeMaxCents: 348000,
          estimatedTotalPriceCents: item.quantity ? item.quantity * 325000 : null,
          referenceCount: 4,
          homologatedReferenceCount: 3,
          ataReferenceCount: 1,
          contractReferenceCount: 3,
          matchedItemLabel: "Notebook corporativo tipo II",
          lastReferenceDate: "18/03/2026",
          officialSourceUrl: "https://pncp.gov.br/app/editais/123/2026/1",
          recentReferences: [
            "18/03/2026 • Orgao A • Notebook corporativo tipo II • preco unitario R$ 3.250,00"
          ],
          summary:
            "Leitura real do PNCP baseada em 4 referencias aderentes ao item, com faixa unitaria recente e pressao competitiva relevante.",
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
        OBJETO: Registro de precos para aquisicao de notebooks corporativos e licencas de seguranca.
        Sera aceita apenas a marca XPT sem mencao expressa a equivalente.
        Atestado de capacidade tecnica correspondente a 50% do objeto.
      `,
      termText: `
        LOTE 1 - NOTEBOOK CORPORATIVO TIPO II
        Equipamento com SSD e memoria RAM minima de 16 GB.
        Quantidade estimada: 25 unidades.

        Item 2 - Licenca de antivirus corporativo com console centralizada.
        Quantidade: 25 licencas.
        Prazo de entrega em ate 7 dias.
      `,
      requirements: [
        {
          id: "req-1",
          analysisId: "analysis-1",
          category: "QUALIFICACAO_TECNICA",
          title: "Atestado de capacidade tecnica",
          description: "Comprovar fornecimento anterior compativel.",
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

    expect(result.procurementObject).toContain("aquisicao de notebooks");
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.itemLabel.toLowerCase()).toContain("lote 1");
    expect(result.items[0]?.itemKind).toBe("LOTE");
    expect(result.items[0]?.itemCode).toBe("1");
    expect(result.items[0]?.quantity).toBe(25);
    expect(result.items[1]?.unit).toContain("licen");
    expect(result.clarificationPoints.length).toBeGreaterThan(0);
    expect(result.impugnationPoints.length).toBeGreaterThan(0);
    expect(result.executiveStatus).toMatch(/PRIORIZAR|ENTRAR_COM_CAUTELA|NAO_PRIORIZAR/);
    expect(result.commercialScore).toBeGreaterThanOrEqual(18);
    expect(result.commercialRecommendation.length).toBeGreaterThan(20);
    expect(result.pricingPositioningSummary).toContain("ancora");
    expect(result.marketSourceSummary).toContain("PNCP");
    expect(result.requiredDocumentHighlights).toContain("Atestado de capacidade tecnica");
    expect(result.objectDiagnostics.clarityScore).toBeGreaterThan(45);
    expect(result.sectionAnalyses.some((item) => item.section === "Objeto")).toBe(true);
  });

  it("builds an executive competition summary using real PNCP samples", async () => {
    const service = createService();
    const result = await service.assess({
      editalText: `
        Objeto da contratacao: aquisicao de notebooks corporativos.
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
    expect(result.commercialScore).toBeGreaterThan(55);
    expect(result.marketSourceSummary).toContain("referencias reais");
    expect(result.executiveStatus).toBe("PRIORIZAR");
  });

  it("flags generic procurement objects and adds a clarification for low readability", async () => {
    const service = createService();
    const result = await service.assess({
      editalText: `
        OBJETO: Contratacao de solucao integrada sob demanda para atendimento das necessidades da administracao.
      `,
      termText: `
        Entrega conforme demanda do orgao.
        Vigencia de 12 meses.
      `,
      requirements: []
    });

    expect(result.objectDiagnostics.readabilityLevel).toBe("LOW");
    expect(result.objectDiagnostics.risks.length).toBeGreaterThan(0);
    expect(
      result.clarificationPoints.some((item) =>
        item.title.includes("Objeto com escopo pouco delimitado")
      )
    ).toBe(true);
    expect(
      result.strategyActions.some((item) =>
        /escopo|quantitativos|entregaveis/i.test(item)
      )
    ).toBe(true);
    expect(result.sectionAnalyses.length).toBeGreaterThan(2);
  });

  it("ignores tabular rows and support clauses that should not become market items", async () => {
    const service = createService();
    const result = await service.assess({
      editalText: `
        OBJETO: Contratacao de solucao de seguranca com appliance principal.
      `,
      termText: `
        26077 UN 2 R$ 2.259,71 R$ 4.519,42
        Suporte tecnico avancado 24 horas por dia para ajudar nas implantacoes
        Item 1 - Appliance de seguranca de rede com firewall e gerenciamento central.
        Quantidade: 2 unidades.
      `,
      requirements: []
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.itemLabel.toLowerCase()).toContain("appliance");
    expect(result.items[0]?.itemLabel.toLowerCase()).not.toContain("26077");
    expect(result.pricingInsights).toHaveLength(1);
    expect(result.pricingInsights[0]?.itemTitle.toLowerCase()).toContain("appliance");
  });

  it("ignores legal clauses numeradas that are not licited items", async () => {
    const service = createService();
    const result = await service.assess({
      editalText: `
        OBJETO: Aquisicao de licencas para pacote Autodesk Architecture Engineering & Construction Collection.
      `,
      termText: `
        item 7 - 2, sem prejuizo das penalidades cabiveis;
        item 19 - 2, o MPSC podera autorizar a troca de modelo ou marca.
        LOTE 1 - Aquisicao de licencas para Pacote de softwares Autodesk Architecture Engineering & Construction Collection.
        Quantidade estimada: 4 unidades.
        Item 1 - Architecture Engineering & Construction Collection Single-user ELD Annual.
        Quantidade: 4 unidades.
      `,
      requirements: []
    });

    expect(result.items).toHaveLength(2);
    expect(result.items.map((item) => item.itemLabel.toLowerCase())).not.toContain(
      "item 7 - 2, sem prejuizo das penalidades cabiveis;"
    );
    expect(result.items.map((item) => item.itemLabel.toLowerCase())).not.toContain(
      "item 19 - 2, o mpsc podera autorizar a troca de modelo ou marca."
    );
    expect(result.items[0]?.itemKind).toBe("LOTE");
    expect(result.items[1]?.itemKind).toBe("ITEM");
    expect(result.pricingInsights).toHaveLength(2);
    expect(result.pricingInsights.every((insight) => !insight.itemTitle.includes("penalidades"))).toBe(
      true
    );
  });

  it("extracts structured items from tabular annex sections before falling back to loose text heuristics", async () => {
    const service = createService();
    const result = await service.assess({
      editalText: `
        1.1. O objeto da presente licitacao e a contratacao de empresa especializada na prestacao de servicos de instalacao e manutencao de ar condicionado, com fornecimento de materiais necessarios ao funcionamento dos equipamentos.
      `,
      termText: `
        ANEXO III
        PLANILHAS DESCRITIVA DOS OBJETOS
        ITEM DESCRICAO QUANT UNID MEDIA DE
        PRECOS PRECO TOTAL
        01
        INSTALACAO DE AR CONDICIONADO DE 9 A 12
        BTUS: com todos os materiais necessarios
        inclusos (Tubo de Cobre de no minimo 3mts).
        Garantia minima do servico de 6 (seis) meses.
        20 Servico R$ 676,67 R$ 13.533,40
        02
        INSTALACAO DE AR CONDICIONADO DE 18 A 24 BTUS:
        com todos os materiais necessarios inclusos.
        20 Servico R$ 976,67 R$ 19.533,40
        03 HIGIENIZACAO DE AR CONDICIONADO DE 9 A 12 BTUS 58 Servico R$ 233,33 R$ 13.533,14
        04 HIGIENIZACAO DE AR CONDICIONADO DE 18 A 24 BTUS 51 Servico R$ 256,67 R$ 13.090,17
        05 HIGIENIZACAO DE AR CONDICIONADO DE GAVETA / ACJ 23 Servico R$ 285,00 R$ 6.555,00
        06 RECARGA DE FLUIDO REFRIGERANTE 130 Servico R$ 333,33 R$ 43.332,90
        07 TROCA DE CAPACITORES 130 Servico R$ 246,67 R$ 32.067,10
        08 TROCA DE ISOLAMENTO 130 Servico R$ 180,00 R$ 23.400,00
        VALOR TOTAL GLOBAL R$ 165.045,11
      `,
      requirements: []
    });

    expect(result.procurementObject.toLowerCase()).toContain("manutencao de ar condicionado");
    expect(result.items).toHaveLength(8);
    expect(result.items[0]?.itemCode).toBe("01");
    expect(result.items[0]?.itemDescription.toLowerCase()).toContain(
      "instalacao de ar condicionado de 9 a 12"
    );
    expect(result.items[0]?.quantity).toBe(20);
    expect(result.items[0]?.unit).toBe("servico");
    expect(result.items[5]?.itemDescription.toLowerCase()).toContain("fluido refrigerante");
    expect(result.items[5]?.quantity).toBe(130);
    expect(result.items.every((item) => item.source === "DOCUMENT_TEXT")).toBe(true);
  });

  it("prioritizes structured PNCP items when the control number is available", async () => {
    const service = createService({
      opportunityStructuredItemsProvider: {
        async lookupStructuredItems() {
          return [
            {
              itemKind: "ITEM",
              itemCode: "1",
              itemDescription: "Notebook - Processador Intel Core i5",
              quantity: 1,
              unit: "unidade",
              confidence: 0.98,
              notes: ["Item estruturado obtido diretamente da API oficial do PNCP."],
              source: "PNCP_STRUCTURED",
              sourceReference: "https://pncp.gov.br/app/editais/11111111000111/2026/42"
            },
            {
              itemKind: "ITEM",
              itemCode: "2",
              itemDescription: "Computadores - Configuracao minima de Desktop",
              quantity: 8,
              unit: "unidade",
              confidence: 0.98,
              notes: ["Item estruturado obtido diretamente da API oficial do PNCP."],
              source: "PNCP_STRUCTURED",
              sourceReference: "https://pncp.gov.br/app/editais/11111111000111/2026/42"
            }
          ];
        }
      }
    });

    const result = await service.assess({
      editalText: `
        Id contratacao PNCP: 11111111000111-1-000042/2026
        Objeto da contratacao: aquisicao de notebooks e desktops.
      `,
      termText: `
        LOTE 01
        1.1 Notebook - Processador Intel Core i5
        Unid. 1
        1.2 Computadores - Configuracao minima de Desktop
        Unid. 8
      `,
      requirements: []
    });

    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.source).toBe("PNCP_STRUCTURED");
    expect(result.items[0]?.itemDescription).toContain("Notebook");
    expect(result.items[0]?.quantity).toBe(1);
    expect(result.items[1]?.quantity).toBe(8);
    expect(result.summary).toContain("estrutura oficial do PNCP");
    expect(result.pricingInsights).toHaveLength(2);
  });
});
