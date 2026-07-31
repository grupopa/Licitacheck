import type { OpportunityCompetitionLevel } from "@prisma/client";

import { countSignalHits, normalizeSearchText } from "@/lib/text";
import type {
  OpportunityIntelligenceProvider,
  OpportunityItemInput,
  PricingInsightResult
} from "@/server/infra/providers/interfaces/opportunity-providers";
import {
  buildOpportunityCoreTokens,
  resolveOpportunityMarketFamily,
  summarizeOpportunityFamilyLabel
} from "@/server/services/opportunity/opportunity-market-normalizer";

type MarketFamilyCatalog = {
  key: string;
  label: string;
  keywords: string[];
  competitionLevel: OpportunityCompetitionLevel;
  averagePublishedSuppliers: number;
  averageUnitPriceCents: number;
  priceRangeMinCents: number;
  priceRangeMaxCents: number;
  recentReferences: string[];
};

const MARKET_FAMILIES: MarketFamilyCatalog[] = [
  {
    key: "notebooks_e_computadores",
    label: "Notebooks e computadores corporativos",
    keywords: ["notebook", "ultrabook", "laptop", "i5", "i7", "memoria ram", "ssd"],
    competitionLevel: "HIGH",
    averagePublishedSuppliers: 8,
    averageUnitPriceCents: 337000,
    priceRangeMinCents: 289000,
    priceRangeMaxCents: 384000,
    recentReferences: [
      "Pregao eletronico para notebooks educacionais com media local de 8 fornecedores publicados.",
      "Aquisicoes de notebooks administrativos com disputa nacional e forte pressao de preco."
    ]
  },
  {
    key: "licenciamento_e_seguranca",
    label: "Licenciamento de software e seguranca",
    keywords: ["antivirus", "endpoint", "kaspersky", "eset", "seguranca", "licenca", "licencas"],
    competitionLevel: "MEDIUM",
    averagePublishedSuppliers: 5,
    averageUnitPriceCents: 28500,
    priceRangeMinCents: 21800,
    priceRangeMaxCents: 36400,
    recentReferences: [
      "Renovacao de licencas de seguranca com 4 a 6 fornecedores habituais.",
      "Contratacoes de protecao de endpoint com disputa moderada e margem apertada."
    ]
  },
  {
    key: "impressao_e_suprimentos",
    label: "Impressao, multifuncionais e suprimentos",
    keywords: ["impressora", "multifuncional", "scanner", "laser", "toner"],
    competitionLevel: "HIGH",
    averagePublishedSuppliers: 7,
    averageUnitPriceCents: 468000,
    priceRangeMinCents: 399000,
    priceRangeMaxCents: 548000,
    recentReferences: [
      "Aquisições de multifuncionais A4/A3 com forte presenca de revendas especializadas.",
      "Mercado costuma ter disputa alta quando nao ha restricao de marca."
    ]
  },
  {
    key: "mobiliario_corporativo",
    label: "Mobiliario corporativo",
    keywords: ["cadeira", "mesa", "armario", "mobiliario", "gaveteiro", "longarina"],
    competitionLevel: "HIGH",
    averagePublishedSuppliers: 9,
    averageUnitPriceCents: 128000,
    priceRangeMinCents: 92000,
    priceRangeMaxCents: 169000,
    recentReferences: [
      "Itens padronizados de mobiliario costumam atrair muitos distribuidores regionais.",
      "Especificacoes muito fechadas reduzem rapidamente a concorrencia observada."
    ]
  },
  {
    key: "limpeza_e_asseio",
    label: "Limpeza, conservacao e higienizacao",
    keywords: ["limpeza", "conservacao", "servico de limpeza", "postos"],
    competitionLevel: "HIGH",
    averagePublishedSuppliers: 10,
    averageUnitPriceCents: 458000,
    priceRangeMinCents: 398000,
    priceRangeMaxCents: 522000,
    recentReferences: [
      "Servicos continuados de limpeza costumam ter volume elevado de interessados.",
      "Diferenca competitiva normalmente esta em custos de mao de obra, insumos e documentacao."
    ]
  },
  {
    key: "vigilancia_e_controle_de_acesso",
    label: "Vigilancia e controle de acesso",
    keywords: ["vigilancia", "vigia", "seguranca patrimonial", "postos"],
    competitionLevel: "MEDIUM",
    averagePublishedSuppliers: 4,
    averageUnitPriceCents: 621000,
    priceRangeMinCents: 548000,
    priceRangeMaxCents: 705000,
    recentReferences: [
      "Mercado com players mais especializados e documentacao trabalhista sensivel.",
      "Criterios de qualificacao tecnica costumam influenciar fortemente a disputa."
    ]
  },
  {
    key: "conectividade_e_rede",
    label: "Conectividade, rede e telecom",
    keywords: ["internet", "link dedicado", "banda larga", "fibra", "mbps", "conectividade"],
    competitionLevel: "MEDIUM",
    averagePublishedSuppliers: 4,
    averageUnitPriceCents: 245000,
    priceRangeMinCents: 192000,
    priceRangeMaxCents: 318000,
    recentReferences: [
      "Disputa depende da cobertura local e do prazo de implantacao.",
      "SLA e redundancia costumam ser os maiores pontos de esclarecimento."
    ]
  },
  {
    key: "generos_alimenticios",
    label: "Generos alimenticios",
    keywords: ["alimentos", "generos", "merenda", "cesta", "arroz", "feijao"],
    competitionLevel: "HIGH",
    averagePublishedSuppliers: 8,
    averageUnitPriceCents: 6400,
    priceRangeMinCents: 5100,
    priceRangeMaxCents: 7900,
    recentReferences: [
      "Itens comuns de merenda tendem a ter ampla concorrencia quando a logistica e viavel.",
      "Condicoes de entrega parcelada e marcas exigidas influenciam a competitividade."
    ]
  },
  {
    key: "saude_hospitalar",
    label: "Saude, medicamentos e material hospitalar",
    keywords: ["medicamento", "insumo", "hospitalar", "luva", "seringa", "equipamento medico"],
    competitionLevel: "MEDIUM",
    averagePublishedSuppliers: 5,
    averageUnitPriceCents: 9800,
    priceRangeMinCents: 7500,
    priceRangeMaxCents: 12900,
    recentReferences: [
      "Mercado responde bem quando especificacoes tecnicas estao abertas e sem marca fechada.",
      "Registro sanitario e equivalencia tecnica precisam ser bem lidos antes da proposta."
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

function matchCatalogFamily(procurementObject: string, item: OpportunityItemInput) {
  const normalizedObject = normalizeSearchText(procurementObject);
  const keywords = resolveItemKeywords(item);
  const coreTokens = new Set(buildOpportunityCoreTokens(item.title));
  const resolvedFamily = resolveOpportunityMarketFamily({
    title: item.title,
    context: procurementObject
  });

  return MARKET_FAMILIES.map((family) => {
    const titleHits = countSignalHits(item.normalizedTitle, family.keywords);
    const objectHits = countSignalHits(normalizedObject, family.keywords);
    const tokenHits = family.keywords.filter((keyword) =>
      keywords.has(normalizeSearchText(keyword))
    ).length;
    const coreTokenHits = family.keywords.filter((keyword) =>
      coreTokens.has(normalizeSearchText(keyword))
    ).length;
    const familyBonus =
      !resolvedFamily.isFallback && family.key === resolvedFamily.familyKey && coreTokenHits > 0
        ? 2
        : 0;
    const score = titleHits * 4 + objectHits + tokenHits * 2 + coreTokenHits * 3 + familyBonus;

    return {
      family,
      score,
      coreTokenHits,
      resolvedFamily
    };
  })
    .filter((entry) => entry.score > 0 && entry.coreTokenHits > 0)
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
        const resolvedFamily = resolveOpportunityMarketFamily({
          title: item.title,
          context: input.procurementObject
        });

        insights.push({
          itemTitle: item.title,
          familyKey: resolvedFamily.familyKey,
          familyLabel: resolvedFamily.familyLabel,
          familyAliases: resolvedFamily.familyAliases,
          familyConfidence: resolvedFamily.confidence,
          competitionLevel: "MANUAL_REVIEW",
          averagePublishedSuppliers: null,
          averageUnitPriceCents: null,
          priceRangeMinCents: null,
          priceRangeMaxCents: null,
          estimatedTotalPriceCents: null,
          referenceCount: 0,
          homologatedReferenceCount: 0,
          ataReferenceCount: 0,
          contractReferenceCount: 0,
          matchedItemLabel: null,
          lastReferenceDate: null,
          officialSourceUrl: null,
          recentReferences: [
            "Base historica local nao encontrou familia comparavel com confianca suficiente."
          ],
          summary:
            `A leitura atual nao localizou amostra historica consistente para este item. ${summarizeOpportunityFamilyLabel(resolvedFamily)} Recomenda-se buscar atas, homologacoes e cotacoes de mercado antes da proposta.`,
          confidence: Math.max(0.38, resolvedFamily.confidence),
          source: "mock_catalog"
        });
        continue;
      }

      const confidence = Math.min(0.58 + match.score * 0.07, 0.94);

      insights.push({
        itemTitle: item.title,
        familyKey: match.family.key,
        familyLabel: match.family.label,
        familyAliases: match.resolvedFamily.familyAliases,
        familyConfidence: match.resolvedFamily.confidence,
        competitionLevel: match.family.competitionLevel,
        averagePublishedSuppliers: match.family.averagePublishedSuppliers,
        averageUnitPriceCents: match.family.averageUnitPriceCents,
        priceRangeMinCents: match.family.priceRangeMinCents,
        priceRangeMaxCents: match.family.priceRangeMaxCents,
        estimatedTotalPriceCents: estimateTotalValue(
          item.quantity,
          match.family.averageUnitPriceCents
        ),
        referenceCount: match.family.recentReferences.length,
        homologatedReferenceCount: Math.max(1, match.family.recentReferences.length - 1),
        ataReferenceCount: 1,
        contractReferenceCount: Math.max(1, match.family.recentReferences.length - 1),
        matchedItemLabel: item.title,
        lastReferenceDate: null,
        officialSourceUrl: null,
        recentReferences: match.family.recentReferences,
        summary:
          match.family.competitionLevel === "HIGH"
            ? `Comparacao local por familia de item sugere disputa forte, com referencias aderentes em ${match.family.label.toLowerCase()} e sensibilidade elevada a preco, prazo e conformidade documental.`
            : `Comparacao local por familia de item sugere concorrencia moderada em ${match.family.label.toLowerCase()}, com vantagem para proposta tecnicamente bem alinhada e documentacao antecipada.`,
        confidence,
        source: "mock_catalog"
      });
    }

    return insights;
  }
}
