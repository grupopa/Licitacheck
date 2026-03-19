import type {
  OpportunityCompetitionLevel
} from "@prisma/client";

import { countSignalHits, normalizeSearchText } from "@/lib/text";
import type {
  OpportunityIntelligenceProvider,
  OpportunityItemInput,
  PricingInsightResult
} from "@/server/providers/interfaces/opportunity-providers";

type MarketFamilyCatalog = {
  key: string;
  label: string;
  keywords: string[];
  competitionLevel: OpportunityCompetitionLevel;
  averageBidders: number;
  averageUnitPriceCents: number;
  priceRangeMinCents: number;
  priceRangeMaxCents: number;
  recentReferences: string[];
};

const MARKET_FAMILIES: MarketFamilyCatalog[] = [
  {
    key: "notebooks_corporativos",
    label: "Notebooks corporativos",
    keywords: ["notebook", "ultrabook", "laptop", "i5", "i7", "memoria ram", "ssd"],
    competitionLevel: "HIGH",
    averageBidders: 8,
    averageUnitPriceCents: 337000,
    priceRangeMinCents: 289000,
    priceRangeMaxCents: 384000,
    recentReferences: [
      "Pregão eletrônico para notebooks educacionais - média de 8 participantes.",
      "Aquisição de notebooks administrativos com disputa nacional e forte pressão de preço."
    ]
  },
  {
    key: "antivirus_licencas",
    label: "Licenças de antivírus e segurança",
    keywords: ["antivirus", "endpoint", "kaspersky", "eset", "seguranca", "licenca", "licencas"],
    competitionLevel: "MEDIUM",
    averageBidders: 5,
    averageUnitPriceCents: 28500,
    priceRangeMinCents: 21800,
    priceRangeMaxCents: 36400,
    recentReferences: [
      "Renovação de licenças de segurança com 4 a 6 fornecedores habituais.",
      "Contratações de proteção de endpoint com disputa moderada e margem apertada."
    ]
  },
  {
    key: "impressoras_e_multifuncionais",
    label: "Impressoras e multifuncionais",
    keywords: ["impressora", "multifuncional", "scanner", "laser", "toner"],
    competitionLevel: "HIGH",
    averageBidders: 7,
    averageUnitPriceCents: 468000,
    priceRangeMinCents: 399000,
    priceRangeMaxCents: 548000,
    recentReferences: [
      "Aquisições de multifuncionais A4/A3 com forte presença de revendas especializadas.",
      "Mercado costuma ter disputa alta quando não há restrição de marca."
    ]
  },
  {
    key: "mobiliario_escritorio",
    label: "Mobiliário corporativo",
    keywords: ["cadeira", "mesa", "armario", "mobiliario", "gaveteiro", "longarina"],
    competitionLevel: "HIGH",
    averageBidders: 9,
    averageUnitPriceCents: 128000,
    priceRangeMinCents: 92000,
    priceRangeMaxCents: 169000,
    recentReferences: [
      "Itens padronizados de mobiliário costumam atrair muitos distribuidores regionais.",
      "Especificações muito fechadas reduzem rapidamente a concorrência observada."
    ]
  },
  {
    key: "limpeza_conservacao",
    label: "Serviços de limpeza e conservação",
    keywords: ["limpeza", "conservacao", "conservação", "servico de limpeza", "postos"],
    competitionLevel: "HIGH",
    averageBidders: 10,
    averageUnitPriceCents: 458000,
    priceRangeMinCents: 398000,
    priceRangeMaxCents: 522000,
    recentReferences: [
      "Serviços continuados de limpeza costumam ter volume elevado de interessados.",
      "Diferença competitiva normalmente está em custos de mão de obra, insumos e documentação."
    ]
  },
  {
    key: "vigilancia_patrimonial",
    label: "Serviços de vigilância",
    keywords: ["vigilancia", "vigilância", "vigia", "seguranca patrimonial", "postos"],
    competitionLevel: "MEDIUM",
    averageBidders: 4,
    averageUnitPriceCents: 621000,
    priceRangeMinCents: 548000,
    priceRangeMaxCents: 705000,
    recentReferences: [
      "Mercado com players mais especializados e documentação trabalhista sensível.",
      "Critérios de qualificação técnica costumam influenciar fortemente a disputa."
    ]
  },
  {
    key: "internet_link_dedicado",
    label: "Links de internet e conectividade",
    keywords: ["internet", "link dedicado", "banda larga", "fibra", "mbps", "conectividade"],
    competitionLevel: "MEDIUM",
    averageBidders: 4,
    averageUnitPriceCents: 245000,
    priceRangeMinCents: 192000,
    priceRangeMaxCents: 318000,
    recentReferences: [
      "Disputa depende da cobertura local e do prazo de implantação.",
      "SLA e redundância costumam ser os maiores pontos de esclarecimento."
    ]
  },
  {
    key: "generos_alimenticios",
    label: "Gêneros alimentícios",
    keywords: ["alimentos", "generos", "gêneros", "merenda", "cesta", "arroz", "feijao"],
    competitionLevel: "HIGH",
    averageBidders: 8,
    averageUnitPriceCents: 6400,
    priceRangeMinCents: 5100,
    priceRangeMaxCents: 7900,
    recentReferences: [
      "Itens comuns de merenda tendem a ter ampla concorrência quando a logística é viável.",
      "Condições de entrega parcelada e marcas exigidas influenciam a competitividade."
    ]
  },
  {
    key: "medicamentos_materiais_hospitalares",
    label: "Medicamentos e materiais hospitalares",
    keywords: ["medicamento", "insumo", "hospitalar", "luva", "seringa", "equipamento medico"],
    competitionLevel: "MEDIUM",
    averageBidders: 5,
    averageUnitPriceCents: 9800,
    priceRangeMinCents: 7500,
    priceRangeMaxCents: 12900,
    recentReferences: [
      "Mercado responde bem quando especificações técnicas estão abertas e sem marca fechada.",
      "Registro sanitário e equivalência técnica precisam ser bem lidos antes da proposta."
    ]
  }
];

function estimateTotalValue(quantity: number | null, averageUnitPriceCents: number) {
  if (!quantity || !Number.isFinite(quantity)) {
    return null;
  }

  return Math.round(quantity * averageUnitPriceCents);
}

function resolveItemKeywords(item: OpportunityItemInput) {
  return new Set([
    ...item.keywords,
    ...normalizeSearchText(item.title)
      .split(/\s+/)
      .filter(Boolean)
  ]);
}

function matchCatalogFamily(
  procurementObject: string,
  item: OpportunityItemInput
) {
  const normalizedObject = normalizeSearchText(procurementObject);
  const keywords = resolveItemKeywords(item);

  return MARKET_FAMILIES.map((family) => {
    const titleHits = countSignalHits(item.normalizedTitle, family.keywords);
    const objectHits = countSignalHits(normalizedObject, family.keywords);
    const tokenHits = family.keywords.filter((keyword) =>
      keywords.has(normalizeSearchText(keyword))
    ).length;
    const score = titleHits * 3 + objectHits + tokenHits * 2;

    return {
      family,
      score
    };
  })
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score)[0];
}

export class MockOpportunityIntelligenceProvider implements OpportunityIntelligenceProvider {
  async lookupMarketData(input: {
    procurementObject: string;
    items: OpportunityItemInput[];
  }): Promise<PricingInsightResult[]> {
    const insights: PricingInsightResult[] = [];

    for (const item of input.items) {
      const match = matchCatalogFamily(input.procurementObject, item);

      if (!match) {
        insights.push({
          itemTitle: item.title,
          familyKey: "manual_review",
          familyLabel: "Referência manual necessária",
          competitionLevel: "MANUAL_REVIEW",
          averageBidders: null,
          averageUnitPriceCents: null,
          priceRangeMinCents: null,
          priceRangeMaxCents: null,
          estimatedTotalPriceCents: null,
          recentReferences: [
            "Base histórica local não encontrou família comparável com confiança suficiente."
          ],
          summary:
            "A leitura atual não localizou amostra histórica consistente para este item. Recomenda-se buscar atas, contratações similares e cotações de mercado antes da proposta.",
          confidence: 0.38,
          source: "mock_catalog"
        });
        continue;
      }

      const confidence = Math.min(0.58 + match.score * 0.07, 0.94);

      insights.push({
        itemTitle: item.title,
        familyKey: match.family.key,
        familyLabel: match.family.label,
        competitionLevel: match.family.competitionLevel,
        averageBidders: match.family.averageBidders,
        averageUnitPriceCents: match.family.averageUnitPriceCents,
        priceRangeMinCents: match.family.priceRangeMinCents,
        priceRangeMaxCents: match.family.priceRangeMaxCents,
        estimatedTotalPriceCents: estimateTotalValue(
          item.quantity,
          match.family.averageUnitPriceCents
        ),
        recentReferences: match.family.recentReferences,
        summary:
          match.family.competitionLevel === "HIGH"
            ? "Histórico local sugere disputa forte e sensibilidade elevada a preço, prazo e conformidade documental."
            : "Histórico local sugere concorrência moderada, com vantagem para proposta tecnicamente bem alinhada e documentação antecipada.",
        confidence,
        source: "mock_catalog"
      });
    }

    return insights;
  }
}
