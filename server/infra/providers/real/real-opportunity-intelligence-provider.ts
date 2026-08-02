import type { OpportunityCompetitionLevel } from "@prisma/client";

import { normalizeSearchText } from "@/lib/text";
import type {
  OpportunityIntelligenceProvider,
  OpportunityItemInput,
  PricingInsightResult
} from "@/server/infra/providers/interfaces/opportunity-providers";
import { logger } from "@/server/infra/logging/logger";
import { fetchJson } from "@/server/infra/providers/shared/http-client";
import {
  type OpportunityMarketFamilyResolution,
  buildOpportunityCoreTokens,
  buildOpportunityMarketTokens,
  resolveOpportunityMarketFamily,
  shareOpportunityFamily
} from "@/server/services/opportunity/opportunity-market-normalizer";
import { parseNumeroControlePncp } from "@/server/services/radar/radar-utils";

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

type PncpAtaRecord = {
  numeroControlePNCPAta: string;
  numeroAtaRegistroPreco: string | null;
  anoAta: number | null;
  numeroControlePNCPCompra: string | null;
  dataAssinatura: string | null;
  vigenciaInicio: string | null;
  vigenciaFim: string | null;
  dataPublicacaoPncp: string;
  objetoContratacao: string;
  cnpjOrgao: string;
  nomeOrgao: string;
};

type PncpAtaListResponse = {
  data: PncpAtaRecord[];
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

type CandidateContract = {
  numeroControlePNCP: string;
  sourceKey: string;
  sourceKind: "contract" | "ata";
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
  score: number;
};

type MatchedReference = {
  contract: CandidateContract;
  item: PncpContractItem;
  score: number;
  unitPriceCents: number | null;
  publishedSuppliersCount: number | null;
  resultsDate: string | null;
};

type PreparedInputItem = OpportunityItemInput & {
  family: OpportunityMarketFamilyResolution;
  coreKeywords: string[];
  expandedKeywords: string[];
};

const providerLogger = logger.child({
  scope: "real-opportunity-intelligence-provider"
});

const MODALITIES_TO_SCAN = [6, 8];
const LOOKBACK_DAYS = 360;
const PAGE_SIZE = 20;
const MAX_PAGES_PER_MODALITY = 3;
const MAX_ATA_PAGES = 2;
const MAX_CONTRACTS_TO_INSPECT = 10;
const MAX_MATCHES_PER_ITEM = 6;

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

function buildContractAppUrl(contract: CandidateContract) {
  if (!contract.numeroControlePNCP) return "https://pncp.gov.br/app/editais";
  const match = contract.numeroControlePNCP.match(/^(\d+)-(\d+)-(\d+)\/(\d{4})$/);

  if (!match) {
    const parsed = parseNumeroControlePncp(contract.numeroControlePNCP);
    if (!parsed) {
      return "https://pncp.gov.br/app/editais";
    }
    return `https://pncp.gov.br/app/editais/${parsed.cnpj}/${parsed.ano}/${parsed.sequencial}`;
  }

  const [, cnpj, , sequencialCompra, anoCompra] = match;

  return `https://pncp.gov.br/app/editais/${cnpj}/${anoCompra}/${Number(sequencialCompra)}`;
}

function buildReferenceUrl(contract: CandidateContract) {
  return buildContractAppUrl(contract);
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

function scoreContractAgainstItems(
  contract: CandidateContract,
  procurementObject: string,
  items: PreparedInputItem[]
) {
  const contractObject = normalizeSearchText(contract.objetoCompra);
  const procurementTokens = buildOpportunityMarketTokens(procurementObject);
  const contractTokens = buildOpportunityMarketTokens(contractObject);
  const contractFamily = resolveOpportunityMarketFamily({
    title: contract.objetoCompra,
    context: procurementObject
  });
  const objectHits = countTokenOverlap(contractTokens, procurementTokens);
  const itemHits = items.reduce((best, item) => {
    const overlap = countTokenOverlap(contractTokens, item.expandedKeywords);
    return Math.max(best, overlap);
  }, 0);
  const familyBonus = items.some((item) => shareOpportunityFamily(item.family, contractFamily))
    ? 5
    : 0;
  const sourceBonus = contract.sourceKind === "ata" ? 1 : 0;

  return itemHits * 4 + objectHits * 2 + sourceBonus + familyBonus;
}

function scoreContractItem(
  itemInput: PreparedInputItem,
  contract: CandidateContract,
  contractItem: PncpContractItem
) {
  const label = normalizeSearchText(
    [contractItem.descricao, contractItem.informacaoComplementar].filter(Boolean).join(" ")
  );
  const labelCoreTokens = buildOpportunityCoreTokens(label);
  const labelTokens = buildOpportunityMarketTokens(label);
  const labelFamily = resolveOpportunityMarketFamily({
    title: label
  });
  const lexicalOverlap = countTokenOverlap(labelCoreTokens, itemInput.coreKeywords);
  const overlap = countTokenOverlap(labelTokens, itemInput.expandedKeywords);

  if (lexicalOverlap === 0 && overlap < 2) {
    return 0;
  }

  const unitBonus =
    normalizeUnit(contractItem.unidadeMedida) &&
    normalizeUnit(contractItem.unidadeMedida) === normalizeUnit(itemInput.unit)
      ? 1
      : 0;
  const quantityBonus =
    itemInput.quantity && contractItem.quantidade && itemInput.quantity === contractItem.quantidade
      ? 1
      : 0;
  const familyBonus =
    lexicalOverlap > 0 && shareOpportunityFamily(itemInput.family, labelFamily) ? 2 : 0;
  const homologationBonus = contractItem.temResultado ? 1 : 0;

  return lexicalOverlap * 5 + Math.max(0, overlap - lexicalOverlap) * 2 + unitBonus + quantityBonus + familyBonus + homologationBonus;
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

function mapAtaToCandidate(record: PncpAtaRecord): CandidateContract | null {
  const linkedPurchase = record.numeroControlePNCPCompra?.trim();

  if (!linkedPurchase) {
    return null;
  }

  return {
    numeroControlePNCP: linkedPurchase,
    sourceKey: `ata:${record.numeroControlePNCPAta}`,
    sourceKind: "ata",
    objetoCompra: record.objetoContratacao,
    dataPublicacaoPncp: record.dataPublicacaoPncp,
    modalidadeNome: "Ata de registro de preco",
    modalidadeId: 0,
    valorTotalEstimado: null,
    valorTotalHomologado: null,
    orgaoEntidade: {
      cnpj: record.cnpjOrgao,
      razaoSocial: record.nomeOrgao
    },
    score: 0
  };
}

async function fetchRecentAtas() {
  const now = new Date();
  const startDate = new Date(now);
  startDate.setDate(now.getDate() - LOOKBACK_DAYS);

  const responses = await Promise.all(
    Array.from({ length: MAX_ATA_PAGES }, (_, index) =>
      fetchJson<PncpAtaListResponse>(
        "https://pncp.gov.br/api/consulta/v1/atas" +
          `?dataInicial=${formatPncpDate(startDate)}` +
          `&dataFinal=${formatPncpDate(now)}` +
          `&pagina=${index + 1}` +
          `&tamanhoPagina=${PAGE_SIZE}`,
        {
          provider: "pncp-opportunity-atas"
        }
      ).catch((error) => {
        providerLogger.warn("PNCP ata listing failed for one page.", {
          page: index + 1,
          error
        });

        return {
          data: []
        };
      })
    )
  );

  return responses
    .flatMap((response) => response.data)
    .map((record) => mapAtaToCandidate(record))
    .filter((record): record is CandidateContract => record !== null);
}

async function fetchContractItems(contract: CandidateContract) {
  const match = contract.numeroControlePNCP.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);

  if (!match) {
    return [];
  }

  const [, cnpj, sequencialCompra, anoCompra] = match;
  const url = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${anoCompra}/${Number(sequencialCompra)}/itens`;

  try {
    return await fetchJson<PncpContractItem[]>(url, {
      provider: "pncp-opportunity-items"
    });
  } catch (error) {
    providerLogger.warn("PNCP contract item listing failed.", {
      numeroControlePNCP: contract.numeroControlePNCP,
      error
    });

    return [];
  }
}

async function fetchItemResults(contract: CandidateContract, itemNumber: number) {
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
    const preparedItems: PreparedInputItem[] = (input.items ?? []).map((item) => ({
      ...item,
      family: resolveOpportunityMarketFamily({
        title: item.title,
        context: input.procurementObject
      }),
      coreKeywords: buildOpportunityCoreTokens(item.title),
      expandedKeywords: buildOpportunityMarketTokens([item.title, ...item.keywords].join(" "))
    }));
    const resultCache = new Map<string, Promise<PncpContractItemResult[]>>();
    const recentContracts = (
      await Promise.all(MODALITIES_TO_SCAN.map((modalityId) => fetchRecentContracts(modalityId)))
    ).flat();
    const recentAtas = await fetchRecentAtas();
    const candidateUniverse = new Map<string, CandidateContract>();

    for (const contract of recentContracts) {
      candidateUniverse.set(contract.numeroControlePNCP, {
        ...contract,
        sourceKey: `contract:${contract.numeroControlePNCP}`,
        sourceKind: "contract",
        score: 0
      });
    }

    for (const ata of recentAtas) {
      if (!candidateUniverse.has(ata.numeroControlePNCP)) {
        candidateUniverse.set(ata.numeroControlePNCP, ata);
      }
    }

    if (candidateUniverse.size === 0) {
      return (await this.dependencies.fallbackProvider?.lookupMarketData(input)) ?? [];
    }

    const candidateContracts = [...candidateUniverse.values()]
      .map((contract) => ({
        ...contract,
        score: scoreContractAgainstItems(contract, input.procurementObject, preparedItems)
      }))
      .filter((contract) => contract.score >= 2)
      .sort((left, right) => right.score - left.score)
      .slice(0, MAX_CONTRACTS_TO_INSPECT);

    if (candidateContracts.length === 0) {
      return (await this.dependencies.fallbackProvider?.lookupMarketData(input)) ?? [];
    }

    const contractItems = await Promise.all(
      candidateContracts.map(async (contract) => ({
        contract,
        items: await fetchContractItems(contract)
      }))
    );

    const insights: PricingInsightResult[] = [];

    for (const item of preparedItems) {
      const matchedCandidates = contractItems
        .flatMap(({ contract, items }) =>
          items.map((contractItem) => ({
            contract,
            item: contractItem,
            score: scoreContractItem(item, contract, contractItem)
          }))
        )
        .filter((entry) => entry.score >= 5)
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
            familyKey: item.family.familyKey,
            familyLabel: item.family.familyLabel,
            familyAliases: item.family.familyAliases,
            familyConfidence: item.family.confidence,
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
              "A busca recente no PNCP nao encontrou item comparavel com confianca suficiente."
            ],
            summary:
              `Ainda nao houve base real suficiente no PNCP para estimar historico de preco e intensidade concorrencial deste item com seguranca. A familia equivalente atual e ${item.family.familyLabel.toLowerCase()}.`,
            confidence: Math.max(0.34, item.family.confidence),
            source: "pncp_api"
          }
        );
        continue;
      }

      const references: MatchedReference[] = await Promise.all(
        matchedCandidates.map(async (candidate) => {
          const cacheKey = `${candidate.contract.sourceKey}:${candidate.item.numeroItem}`;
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
          const publishedSuppliersCount =
            results.length > 0
              ? new Set(
                  results
                    .map((entry) => entry.niFornecedor)
                    .filter((value): value is string => Boolean(value))
                ).size || results.length
              : null;

          return {
            contract: candidate.contract,
            item: candidate.item,
            score: candidate.score,
            unitPriceCents: resultPrices[0] ?? toCents(candidate.item.valorUnitarioEstimado),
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
      const ataReferenceCount = references.filter(
        (reference) => reference.contract.sourceKind === "ata"
      ).length;
      const contractReferenceCount = references.length - ataReferenceCount;
      const homologatedReferenceCount = references.filter(
        (reference) => reference.publishedSuppliersCount != null
      ).length;
      const estimatedTotalPriceCents =
        range.average && item.quantity ? Math.round(range.average * item.quantity) : null;
      const recentReferences = references.slice(0, 4).map((reference) => {
        const publishedDate = reference.resultsDate
          ? new Date(reference.resultsDate).toLocaleDateString("pt-BR")
          : "sem data";
        const sourceLabel =
          reference.contract.sourceKind === "ata" ? "Ata recente" : "Compra recente";
        const homologationLabel =
          reference.publishedSuppliersCount != null
            ? "com homologacao publicada"
            : "sem homologacao detalhada";
        const priceLabel = reference.unitPriceCents
          ? `preco unitario ${new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: "BRL",
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            }).format(reference.unitPriceCents / 100)}`
          : "preco unitario nao publicado";

        const orgaoName = reference.contract.orgaoEntidade?.razaoSocial ?? "orgao nao informado";
        return `${publishedDate} - ${sourceLabel} - ${homologationLabel} - ${truncate(orgaoName, 48)} - ${truncate(reference.item.descricao ?? "", 72)} - ${priceLabel}`;
      });

      const confidence = Math.min(
        0.46 +
          Math.min(0.24, references.length * 0.06) +
          Math.min(0.14, homologatedReferenceCount * 0.04) +
          Math.min(0.1, item.family.confidence * 0.1) +
          Math.min(0.12, (topReference?.score ?? 0) * 0.02),
        0.93
      );
      const supplierLabel =
        averagePublishedSuppliers != null
          ? `${averagePublishedSuppliers.toFixed(1)} fornecedor(es) com resultado publicado por amostra`
          : "sem amostra consistente de fornecedores com resultado publicado";
      const minObservedPrice = range.min ?? range.average;
      const maxObservedPrice = range.max ?? range.average;
      const sourceComposition =
        ataReferenceCount > 0 && contractReferenceCount > 0
          ? `${contractReferenceCount} contratacao(oes) e ${ataReferenceCount} ata(s) recente(s) do PNCP`
          : ataReferenceCount > 0
            ? `${ataReferenceCount} ata(s) recente(s) do PNCP`
            : `${contractReferenceCount} contratacao(oes) recente(s) do PNCP`;
      const homologationLabel =
        homologatedReferenceCount > 0
          ? `${homologatedReferenceCount} referencia(s) com homologacao ou resultado publicado`
          : "sem massa suficiente de homologacoes detalhadas";
      const summary = [
        `Leitura real do PNCP baseada em ${references.length} referencia(s) aderentes ao item, considerando ${sourceComposition}.`,
        `Comparacao aprofundada por familia equivalente: ${item.family.familyLabel.toLowerCase()}, com ${homologationLabel}.`,
        range.average && minObservedPrice && maxObservedPrice
          ? `Faixa unitaria observada entre ${new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: "BRL",
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            }).format(minObservedPrice / 100)} e ${new Intl.NumberFormat("pt-BR", {
              style: "currency",
              currency: "BRL",
              minimumFractionDigits: 2,
              maximumFractionDigits: 2
            }).format(maxObservedPrice / 100)}.`
          : "Nao houve preco unitario homologado suficiente para formar faixa estatistica robusta.",
        `Sinal concorrencial estimado como ${competitionLevel === "HIGH" ? "alto" : competitionLevel === "MEDIUM" ? "moderado" : competitionLevel === "LOW" ? "mais controlado" : "dependente de revisao manual"}, com ${supplierLabel}.`
      ].join(" ");

      insights.push({
        itemTitle: item.title,
        familyKey: item.family.familyKey,
        familyLabel: item.family.familyLabel,
        familyAliases: item.family.familyAliases,
        familyConfidence: item.family.confidence,
        competitionLevel,
        averagePublishedSuppliers,
        averageUnitPriceCents: range.average,
        priceRangeMinCents: range.min,
        priceRangeMaxCents: range.max,
        estimatedTotalPriceCents,
        referenceCount: references.length,
        homologatedReferenceCount,
        ataReferenceCount,
        contractReferenceCount,
        matchedItemLabel: topReference?.item.descricao ?? null,
        lastReferenceDate:
          references
            .map((reference) => reference.resultsDate)
            .filter((value): value is string => Boolean(value))
            .sort((left, right) => right.localeCompare(left))[0] ?? null,
        officialSourceUrl: topReference ? buildReferenceUrl(topReference.contract) : null,
        recentReferences,
        summary,
        confidence,
        source: "pncp_api"
      });
    }

    return insights;
  }
}
