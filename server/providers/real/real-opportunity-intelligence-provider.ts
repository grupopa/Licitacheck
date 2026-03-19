import type { OpportunityCompetitionLevel } from "@prisma/client";

import { extractMeaningfulTokens, normalizeSearchText } from "@/lib/text";
import type {
  OpportunityIntelligenceProvider,
  OpportunityItemInput,
  PricingInsightResult
} from "@/server/providers/interfaces/opportunity-providers";
import { logger } from "@/server/logging/logger";
import { fetchJson } from "@/server/providers/shared/http-client";

type PncpContractRecord = {
  numeroControlePNCP: string;
  objetoCompra: string;
  dataPublicacaoPncp: string;
  modalidadeNome: string;
  modalidadeId: number;
  valorTotalEstimado: number | null;
  valorTotalHomologado: number | null;
  orgaoEntidade: {
    cnpj: string;
    razaoSocial: string;
  };
};

type PncpContractListResponse = {
  data: PncpContractRecord[];
};

type PncpContractItem = {
  numeroItem: number;
  descricao: string;
  valorUnitarioEstimado: number | null;
  valorTotal: number | null;
  quantidade: number | null;
  unidadeMedida: string | null;
  temResultado: boolean;
  informacaoComplementar: string | null;
};

type PncpContractItemResult = {
  niFornecedor: string | null;
  nomeRazaoSocialFornecedor: string | null;
  valorUnitarioHomologado: number | null;
  valorTotalHomologado: number | null;
  quantidadeHomologada: number | null;
  dataResultado: string | null;
};

type CandidateContract = PncpContractRecord & {
  score: number;
};

type MatchedReference = {
  contract: PncpContractRecord;
  item: PncpContractItem;
  score: number;
  unitPriceCents: number | null;
  publishedSuppliersCount: number | null;
  resultsDate: string | null;
};

const providerLogger = logger.child({
  scope: "real-opportunity-intelligence-provider"
});

const MODALITIES_TO_SCAN = [6, 8];
const LOOKBACK_DAYS = 360;
const PAGE_SIZE = 20;
const MAX_PAGES_PER_MODALITY = 3;
const MAX_CONTRACTS_TO_INSPECT = 10;
const MAX_MATCHES_PER_ITEM = 6;

const ITEM_STOPWORDS = new Set([
  "para",
  "com",
  "sem",
  "item",
  "lote",
  "grupo",
  "objeto",
  "contratacao",
  "aquisicao",
  "prestacao",
  "servico",
  "servicos",
  "fornecimento",
  "empresa",
  "licitante",
  "material",
  "materiais",
  "solucao",
  "solucoes",
  "equipamento",
  "equipamentos",
  "demanda",
  "atender",
  "atendimento",
  "conforme",
  "termo",
  "referencia",
  "edital"
]);

function formatPncpDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}${month}${day}`;
}

function truncate(value: string, maxLength = 160) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 3).trim()}...` : value;
}

function toCents(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return Math.round(value * 100);
}

function calculateRange(values: number[]) {
  if (values.length === 0) {
    return {
      min: null,
      max: null,
      average: null
    };
  }

  const sorted = [...values].sort((left, right) => left - right);
  const sum = values.reduce((accumulator, current) => accumulator + current, 0);

  return {
    min: sorted[0] ?? null,
    max: sorted.at(-1) ?? null,
    average: Math.round(sum / values.length)
  };
}

function buildFallbackContractUrl(contract: PncpContractRecord) {
  return `https://pncp.gov.br/app/editais/${contract.orgaoEntidade.cnpj}/${contract.numeroControlePNCP.match(/-(\d+)-/)?.[1] ?? contract.modalidadeId}/${contract.numeroControlePNCP.match(/\/(\d+)$/)?.[1] ?? ""}`;
}

function buildContractAppUrl(contract: PncpContractRecord) {
  const match = contract.numeroControlePNCP.match(/^(\d+)-1-(\d+)\/(\d{4})$/);

  if (!match) {
    return buildFallbackContractUrl(contract);
  }

  const [, cnpj, sequencialCompra, anoCompra] = match;

  return `https://pncp.gov.br/app/editais/${cnpj}/${anoCompra}/${Number(sequencialCompra)}`;
}

function normalizeUnit(value: string | null) {
  if (!value) {
    return null;
  }

  const normalized = normalizeSearchText(value);

  if (normalized.startsWith("un")) {
    return "unidade";
  }

  if (normalized.startsWith("mes")) {
    return "mes";
  }

  if (normalized.startsWith("hora")) {
    return "hora";
  }

  if (normalized.startsWith("kit")) {
    return "kit";
  }

  if (normalized.startsWith("posto")) {
    return "posto";
  }

  return normalized || null;
}

function resolveCompetitionLevel(referenceCount: number, averagePublishedSuppliers: number | null) {
  if (referenceCount === 0) {
    return "MANUAL_REVIEW" as OpportunityCompetitionLevel;
  }

  if ((averagePublishedSuppliers ?? 0) >= 5 || referenceCount >= 5) {
    return "HIGH" as OpportunityCompetitionLevel;
  }

  if ((averagePublishedSuppliers ?? 0) >= 2 || referenceCount >= 3) {
    return "MEDIUM" as OpportunityCompetitionLevel;
  }

  return "LOW" as OpportunityCompetitionLevel;
}

function countTokenOverlap(left: string[], right: string[]) {
  const rightSet = new Set(right);

  return left.filter((token) => rightSet.has(token)).length;
}

function buildItemTokens(value: string) {
  return extractMeaningfulTokens(value, ITEM_STOPWORDS, 3).slice(0, 14);
}

function scoreContractAgainstItems(contract: PncpContractRecord, procurementObject: string, items: OpportunityItemInput[]) {
  const contractObject = normalizeSearchText(contract.objetoCompra);
  const procurementTokens = buildItemTokens(procurementObject);
  const objectHits = countTokenOverlap(buildItemTokens(contractObject), procurementTokens);
  const itemHits = items.reduce((best, item) => {
    const overlap = countTokenOverlap(buildItemTokens(contractObject), item.keywords);
    return Math.max(best, overlap);
  }, 0);

  return itemHits * 3 + objectHits;
}

function scoreContractItem(itemInput: OpportunityItemInput, contractItem: PncpContractItem) {
  const label = normalizeSearchText(
    [contractItem.descricao, contractItem.informacaoComplementar].filter(Boolean).join(" ")
  );
  const labelTokens = buildItemTokens(label);
  const overlap = countTokenOverlap(labelTokens, itemInput.keywords);
  const unitBonus =
    normalizeUnit(contractItem.unidadeMedida) &&
    normalizeUnit(contractItem.unidadeMedida) === normalizeUnit(itemInput.unit)
      ? 1
      : 0;
  const quantityBonus =
    itemInput.quantity && contractItem.quantidade && itemInput.quantity === contractItem.quantidade
      ? 1
      : 0;

  return overlap * 3 + unitBonus + quantityBonus;
}

async function fetchRecentContracts(modalityId: number) {
  const now = new Date();
  const startDate = new Date(now);
  startDate.setDate(now.getDate() - LOOKBACK_DAYS);

  const responses = await Promise.all(
    Array.from({ length: MAX_PAGES_PER_MODALITY }, (_, index) =>
      fetchJson<PncpContractListResponse>(
        "https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao" +
          `?dataInicial=${formatPncpDate(startDate)}` +
          `&dataFinal=${formatPncpDate(now)}` +
          `&codigoModalidadeContratacao=${modalityId}` +
          `&pagina=${index + 1}` +
          `&tamanhoPagina=${PAGE_SIZE}`,
        {
          provider: "pncp-opportunity-contracts"
        }
      ).catch((error) => {
        providerLogger.warn("PNCP contract listing failed for one modality page.", {
          modalityId,
          page: index + 1,
          error
        });

        return {
          data: []
        };
      })
    )
  );

  const uniqueContracts = new Map<string, PncpContractRecord>();

  for (const contract of responses.flatMap((response) => response.data)) {
    if (!uniqueContracts.has(contract.numeroControlePNCP)) {
      uniqueContracts.set(contract.numeroControlePNCP, contract);
    }
  }

  return [...uniqueContracts.values()];
}

async function fetchContractItems(contract: PncpContractRecord) {
  const match = contract.numeroControlePNCP.match(/^(\d+)-1-(\d+)\/(\d{4})$/);

  if (!match) {
    return [];
  }

  const [, cnpj, sequencialCompra, anoCompra] = match;
  const url = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${anoCompra}/${Number(sequencialCompra)}/itens`;

  try {
    const response = await fetchJson<PncpContractItem[]>(url, {
      provider: "pncp-opportunity-items"
    });

    return response;
  } catch (error) {
    providerLogger.warn("PNCP contract item listing failed.", {
      numeroControlePNCP: contract.numeroControlePNCP,
      error
    });

    return [];
  }
}

async function fetchItemResults(contract: PncpContractRecord, itemNumber: number) {
  const match = contract.numeroControlePNCP.match(/^(\d+)-1-(\d+)\/(\d{4})$/);

  if (!match) {
    return [];
  }

  const [, cnpj, sequencialCompra, anoCompra] = match;
  const url =
    `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${anoCompra}/${Number(sequencialCompra)}` +
    `/itens/${itemNumber}/resultados`;

  try {
    return await fetchJson<PncpContractItemResult[]>(url, {
      provider: "pncp-opportunity-results"
    });
  } catch (error) {
    providerLogger.warn("PNCP item results lookup failed.", {
      numeroControlePNCP: contract.numeroControlePNCP,
      itemNumber,
      error
    });

    return [];
  }
}

type Dependencies = {
  fallbackProvider?: OpportunityIntelligenceProvider;
};

export class RealOpportunityIntelligenceProvider implements OpportunityIntelligenceProvider {
  constructor(private readonly dependencies: Dependencies = {}) {}

  async lookupMarketData(input: {
    procurementObject: string;
    items: OpportunityItemInput[];
  }): Promise<PricingInsightResult[]> {
    const resultCache = new Map<string, Promise<PncpContractItemResult[]>>();
    const recentContracts = (
      await Promise.all(MODALITIES_TO_SCAN.map((modalityId) => fetchRecentContracts(modalityId)))
    ).flat();

    if (recentContracts.length === 0) {
      return (
        (await this.dependencies.fallbackProvider?.lookupMarketData(input)) ??
        []
      );
    }

    const candidateContracts = recentContracts
      .map((contract) => ({
        ...contract,
        score: scoreContractAgainstItems(contract, input.procurementObject, input.items)
      }))
      .filter((contract) => contract.score >= 2)
      .sort((left, right) => right.score - left.score)
      .slice(0, MAX_CONTRACTS_TO_INSPECT);

    if (candidateContracts.length === 0) {
      return (
        (await this.dependencies.fallbackProvider?.lookupMarketData(input)) ??
        []
      );
    }

    const contractItems = await Promise.all(
      candidateContracts.map(async (contract) => ({
        contract,
        items: await fetchContractItems(contract)
      }))
    );

    const insights: PricingInsightResult[] = [];

    for (const item of input.items) {
      const matchedCandidates = contractItems
        .flatMap(({ contract, items }) =>
          items.map((contractItem) => ({
            contract,
            item: contractItem,
            score: scoreContractItem(item, contractItem)
          }))
        )
        .filter((entry) => entry.score >= 2)
        .sort((left, right) => right.score - left.score)
        .slice(0, MAX_MATCHES_PER_ITEM);

      if (matchedCandidates.length === 0) {
        const fallback =
          (await this.dependencies.fallbackProvider?.lookupMarketData({
            procurementObject: input.procurementObject,
            items: [item]
          })) ?? [];

        insights.push(
          fallback[0] ?? {
            itemTitle: item.title,
            familyKey: "manual_review",
            familyLabel: "Sem amostra real suficiente",
            competitionLevel: "MANUAL_REVIEW",
            averagePublishedSuppliers: null,
            averageUnitPriceCents: null,
            priceRangeMinCents: null,
            priceRangeMaxCents: null,
            estimatedTotalPriceCents: null,
            referenceCount: 0,
            matchedItemLabel: null,
            lastReferenceDate: null,
            officialSourceUrl: null,
            recentReferences: [
              "A busca recente no PNCP nao encontrou item comparavel com confianca suficiente."
            ],
            summary:
              "Ainda nao houve base real suficiente no PNCP para estimar historico de preco e intensidade concorrencial deste item com seguranca.",
            confidence: 0.34,
            source: "pncp_api"
          }
        );
        continue;
      }

      const references: MatchedReference[] = await Promise.all(
        matchedCandidates.map(async (candidate) => {
          const cacheKey = `${candidate.contract.numeroControlePNCP}:${candidate.item.numeroItem}`;
          const resultsPromise = candidate.item.temResultado
            ? resultCache.get(cacheKey) ??
              fetchItemResults(candidate.contract, candidate.item.numeroItem)
            : Promise.resolve([]);

          if (candidate.item.temResultado && !resultCache.has(cacheKey)) {
            resultCache.set(cacheKey, resultsPromise);
          }

          const results = await resultsPromise;
          const resultPrices = results
            .map((entry) => toCents(entry.valorUnitarioHomologado))
            .filter((value): value is number => value !== null);
          const publishedSuppliersCount = results.length > 0 ? new Set(
            results
              .map((entry) => entry.niFornecedor)
              .filter((value): value is string => Boolean(value))
          ).size || results.length : null;

          return {
            contract: candidate.contract,
            item: candidate.item,
            score: candidate.score,
            unitPriceCents:
              resultPrices[0] ??
              toCents(candidate.item.valorUnitarioEstimado),
            publishedSuppliersCount,
            resultsDate:
              results.find((entry) => entry.dataResultado)?.dataResultado ??
              candidate.contract.dataPublicacaoPncp
          };
        })
      );

      const validPrices = references
        .map((reference) => reference.unitPriceCents)
        .filter((value): value is number => value !== null);
      const range = calculateRange(validPrices);
      const averagePublishedSuppliers = (() => {
        const values = references
          .map((reference) => reference.publishedSuppliersCount)
          .filter((value): value is number => value !== null && value > 0);

        if (values.length === 0) {
          return null;
        }

        return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1));
      })();

      const competitionLevel = resolveCompetitionLevel(
        references.length,
        averagePublishedSuppliers
      );
      const topReference = references[0] ?? null;
      const estimatedTotalPriceCents =
        range.average && item.quantity
          ? Math.round(range.average * item.quantity)
          : null;
      const recentReferences = references.slice(0, 4).map((reference) => {
        const publishedDate = reference.resultsDate
          ? new Date(reference.resultsDate).toLocaleDateString("pt-BR")
          : "sem data";
        const priceLabel = reference.unitPriceCents
          ? `preco unitario ${new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: "BRL"
            }).format(reference.unitPriceCents / 100)}`
          : "preco unitario nao publicado";

        return `${publishedDate} • ${truncate(reference.contract.orgaoEntidade.razaoSocial, 48)} • ${truncate(reference.item.descricao, 72)} • ${priceLabel}`;
      });

      const confidence = Math.min(
        0.46 +
          Math.min(0.24, references.length * 0.06) +
          Math.min(0.18, (topReference?.score ?? 0) * 0.03),
        0.93
      );
      const supplierLabel =
        averagePublishedSuppliers != null
          ? `${averagePublishedSuppliers.toFixed(1)} fornecedor(es) com resultado publicado por amostra`
          : "sem amostra consistente de fornecedores com resultado publicado";
      const minObservedPrice = range.min ?? range.average;
      const maxObservedPrice = range.max ?? range.average;
      const summary = [
        `Leitura real do PNCP baseada em ${references.length} referencia(s) aderentes ao item.`,
        range.average && minObservedPrice && maxObservedPrice
          ? `Faixa unitaria observada entre ${new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: "BRL"
            }).format(minObservedPrice / 100)} e ${new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: "BRL"
            }).format(maxObservedPrice / 100)}.`
          : "Nao houve preco unitario homologado suficiente para formar faixa estatistica robusta.",
        `Sinal concorrencial estimado como ${competitionLevel === "HIGH" ? "alto" : competitionLevel === "MEDIUM" ? "moderado" : competitionLevel === "LOW" ? "mais controlado" : "dependente de revisao manual"}, com ${supplierLabel}.`
      ].join(" ");

      insights.push({
        itemTitle: item.title,
        familyKey: `pncp_${item.normalizedTitle.slice(0, 36).replace(/\s+/g, "_")}`,
        familyLabel: "Historico real PNCP",
        competitionLevel,
        averagePublishedSuppliers,
        averageUnitPriceCents: range.average,
        priceRangeMinCents: range.min,
        priceRangeMaxCents: range.max,
        estimatedTotalPriceCents,
        referenceCount: references.length,
        matchedItemLabel: topReference?.item.descricao ?? null,
        lastReferenceDate: references
          .map((reference) => reference.resultsDate)
          .filter((value): value is string => Boolean(value))
          .sort((left, right) => right.localeCompare(left))[0] ?? null,
        officialSourceUrl: topReference ? buildContractAppUrl(topReference.contract) : null,
        recentReferences,
        summary,
        confidence,
        source: "pncp_api"
      });
    }

    return insights;
  }
}
