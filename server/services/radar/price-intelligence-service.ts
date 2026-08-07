import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { fetchJson } from "@/server/infra/providers/shared/http-client";
import { serverEnv } from "@/server/config/env";
import { delay } from "@/server/services/radar/radar-utils";
import { normalizeSearchText } from "@/server/services/radar/opportunity-normalization";
import {
  buildRadarPncpIntegratedSearchUrl,
  buildPncpSearchItemUrl,
  fetchRadarIntegratedSearchPage
} from "@/server/services/radar/radar-pncp-client";
import { fetchPncpPurchaseItems, fetchPncpPurchaseItemResults } from "@/server/services/radar/radar-detail-service";
import { buildPncpOpportunityUrl, parseNumeroControlePncp } from "@/server/services/radar/radar-utils";
import type {
  PncpIntegratedSearchItem,
  PncpIntegratedSearchResponse,
  PncpPurchaseItem,
  PncpPurchaseItemResult
} from "@/server/services/radar/radar-server-types";

const piLogger = logger.child({ scope: "price-intelligence" });

const STOP_WORDS = new Set([
  "para", "com", "dos", "das", "nos", "nas", "de", "da", "do", "em",
  "por", "sem", "sob", "uma", "uns", "umas", "que", "a", "o", "e",
  "nao", "se", "ou", "mais", "como", "cada", "entre", "ate", "pelo"
]);

const DEFAULT_PRICE_LOOKBACK_MONTHS = 24;
const MAX_PNCP_ITEM_ENRICHMENTS_PER_SEARCH = 8;
const MAX_PNCP_SUPPLIER_ENRICHMENTS_ON_CACHE_HIT = 12;
const PNCP_HISTORICAL_PAGE_RETRIES = 2;

export function normalizeItemDescription(text: string | null | undefined) {
  const raw = String(text ?? "").trim();
  if (!raw) return "";

  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractTokens(text: string | null | undefined) {
  const normalized = normalizeItemDescription(text);
  if (!normalized) return [] as string[];

  return normalized
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

export function tokenizeForCache(itemDescription: string, catmatCode?: string | null, catserCode?: string | null) {
  const tokens = extractTokens(itemDescription).sort();
  const codes = [catmatCode, catserCode].filter(Boolean).sort();
  return [...tokens, ...codes].join("|").slice(0, 400) || null;
}

export type PriceIntelligenceSearchTerms = {
  keywords: string[];
  catmatCode?: string;
  catserCode?: string;
  agencyCnpj?: string;
  agencyName?: string;
  unitCode?: string;
  unitName?: string;
  city?: string;
  uf?: string;
  modality?: string;
};

export function extractSearchTermsFromOpportunity(opportunity: {
  objetoCompra?: string | null;
  modalidadeNome?: string | null;
  agencyCnpj?: string | null;
  agencyName?: string | null;
  unitCode?: string | null;
  unitName?: string | null;
  city?: string | null;
  uf?: string | null;
  items?: Array<{
    description?: string | null;
    catmatCode?: string | null;
    catserCode?: string | null;
  }>;
}) {
  const terms: PriceIntelligenceSearchTerms = {
    keywords: []
  };

  const objectTokens = extractTokens(opportunity.objetoCompra ?? "");

  if (objectTokens.length > 0) {
    terms.keywords.push(...objectTokens);
  }

  if (opportunity.modalidadeNome) {
    terms.modality = opportunity.modalidadeNome;
  }

  if (opportunity.agencyCnpj) {
    terms.agencyCnpj = opportunity.agencyCnpj;
  }

  if (opportunity.agencyName) {
    terms.agencyName = opportunity.agencyName;
  }

  if (opportunity.unitCode) {
    terms.unitCode = opportunity.unitCode;
  }

  if (opportunity.unitName) {
    terms.unitName = opportunity.unitName;
  }

  if (opportunity.city) {
    terms.city = opportunity.city;
  }

  if (opportunity.uf) {
    terms.uf = opportunity.uf;
  }

  if (opportunity.items && opportunity.items.length > 0) {
    const firstItemWithCatmat = opportunity.items.find((item) => Boolean(item.catmatCode?.trim()));
    const firstItemWithCatser = opportunity.items.find((item) => Boolean(item.catserCode?.trim()));
    if (firstItemWithCatmat?.catmatCode) terms.catmatCode = firstItemWithCatmat.catmatCode;
    if (firstItemWithCatser?.catserCode) terms.catserCode = firstItemWithCatser.catserCode;

    for (const item of opportunity.items) {
      const itemTokens = extractTokens(item.description ?? "");
      for (const token of itemTokens) {
        if (!terms.keywords.includes(token) && token.length >= 3) {
          terms.keywords.push(token);
        }
      }
    }
  }

  terms.keywords = terms.keywords.slice(0, 12);

  piLogger.info("Extracted price intelligence search terms.", {
    keywordCount: terms.keywords.length,
    keywords: terms.keywords,
    hasCatmat: Boolean(terms.catmatCode),
    hasCatser: Boolean(terms.catserCode),
    uf: terms.uf
  });

  return terms;
}

export function calculateSimilarity(textA: string | null | undefined, textB: string | null | undefined) {
  const normalizedA = normalizeItemDescription(textA);
  const normalizedB = normalizeItemDescription(textB);

  if (!normalizedA || !normalizedB) return 0;

  const tokensA = new Set(normalizedA.split(/\s+/));
  const tokensB = new Set(normalizedB.split(/\s+/));

  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  const intersection = new Set([...tokensA].filter((t) => tokensB.has(t)));
  const union = new Set([...tokensA, ...tokensB]);

  return intersection.size / union.size;
}

export function detectOutliers(values: number[]) {
  if (values.length < 4) return { outliers: new Set<number>(), clean: values };

  const sorted = [...values].sort((a, b) => a - b);
  const q1Index = Math.floor(sorted.length * 0.25);
  const q3Index = Math.floor(sorted.length * 0.75);
  const q1 = sorted[q1Index];
  const q3 = sorted[q3Index];
  const iqr = q3 - q1;
  const lowerBound = q1 - 1.5 * iqr;
  const upperBound = q3 + 1.5 * iqr;

  const outliers = new Set<number>();
  const clean: number[] = [];

  for (const value of values) {
    if (value < lowerBound || value > upperBound) {
      outliers.add(value);
    } else {
      clean.push(value);
    }
  }

  return { outliers, clean };
}

export type HistoricalPriceResult = {
  id?: string;
  source: string;
  sourceUrl: string | null;
  procurementId: string | null;
  pncpControlNumber: string | null;
  agencyName: string | null;
  agencyCnpj: string | null;
  unitCode: string | null;
  unitName: string | null;
  city: string | null;
  state: string | null;
  modality: string | null;
  object: string | null;
  itemDescription: string | null;
  catmatCode: string | null;
  catserCode: string | null;
  quantity: number | null;
  unit: string | null;
  estimatedUnitValue: number | null;
  homologatedUnitValue: number | null;
  totalValue: number | null;
  supplierName: string | null;
  supplierCnpj: string | null;
  resultDate: string | null;
  homologationDate: string | null;
  publicationDate: string | null;
  similarityScore: number;
  usedInCalculation?: boolean;
  rejectionReason?: string | null;
};

export type SourceBreakdown = Record<string, {
  total: number;
  usedForCalculation: number;
  rejected: number;
}>;

export type PriceScopeBenchmark = {
  label: string;
  recordCount: number;
  medianUnitPrice: number | null;
  averageUnitPrice: number | null;
  minUnitPrice: number | null;
  maxUnitPrice: number | null;
};

export type PriceScopeBenchmarks = {
  sameUnit: PriceScopeBenchmark | null;
  sameAgency: PriceScopeBenchmark | null;
  sameCity: PriceScopeBenchmark | null;
  sameUf: PriceScopeBenchmark | null;
};

export type PriceIntelligenceResult = {
  status: "confidential" | "not_informed" | "has_estimate";
  opportunityEstimatedValue: number | null;
  probableUnitPrice: number | null;
  probableTotalValue: number | null;
  confidence: "ALTA" | "MEDIA" | "BAIXA" | "INSUFICIENTE";
  recordCount: number;
  medianPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  p25: number | null;
  p75: number | null;
  lastSimilarPurchase: {
    date: string | null;
    agency: string | null;
    price: number | null;
    supplier: string | null;
  } | null;
  bestMatchingAgency: string | null;
  bestSupplier: string | null;
  records: HistoricalPriceResult[];
  summary: string;
  discardedOutliers: number;
  sourceBreakdown: SourceBreakdown;
  totalRecordsFound: number;
  totalRecordsUsed: number;
  totalRecordsRejected: number;
  calculationSources: string[];
  hasMixedSources: boolean;
  scopeBenchmarks: PriceScopeBenchmarks;
  calculationScopeLabel: string | null;
};

export async function searchHistoricalPrices(
  searchTerms: PriceIntelligenceSearchTerms,
  opportunityQuantity?: number | null
): Promise<PriceIntelligenceResult> {
  const now = Date.now();
  const cacheSignature = tokenizeForCache(searchTerms.keywords.join(" "), searchTerms.catmatCode, searchTerms.catserCode);

  let cachedRecords: HistoricalPriceResult[] = [];

  if (cacheSignature) {
    const cached = await prisma.historicalPriceRecord.findMany({
      where: { itemSignature: cacheSignature },
      orderBy: { homologationDate: "desc" },
      take: 200
    });

    if (cached.length >= 8) {
      piLogger.info("Price intelligence cache hit.", { signature: cacheSignature, count: cached.length });
      cachedRecords = cached.map(mapRecordToResult);
      const cachedWithSuppliers = await enrichSuppliersForCachedRecords(cachedRecords);
      const cachedResult = buildPriceIntelligenceResult(cachedWithSuppliers, opportunityQuantity, searchTerms);
      if (cachedResult.totalRecordsUsed > 0) {
        return cachedResult;
      }

      piLogger.info("Price intelligence cache fallback to live search (no usable records).", {
        signature: cacheSignature,
        count: cached.length
      });
    }

    cachedRecords = cached.map(mapRecordToResult);
  }

  const [pncpResults, comprasGovResults] = await Promise.all([
    searchPncpHistoricalPrices(searchTerms),
    searchComprasGovHistoricalPrices(searchTerms)
  ]);

  const mergedRecords = dedupeAndMergeRecords([...cachedRecords, ...pncpResults, ...comprasGovResults]);

  if (mergedRecords.length > 0 && cacheSignature) {
    await persistHistoricalPriceRecords(mergedRecords, cacheSignature).catch((error) => {
      piLogger.warn("Failed to persist historical price records.", { error });
    });
  }

  const elapsed = Date.now() - now;
  piLogger.info("Price intelligence search completed.", {
    signature: cacheSignature,
    totalRecords: mergedRecords.length,
    pncpRecords: pncpResults.length,
    comprasGovRecords: comprasGovResults.length,
    cachedRecords: cachedRecords.length,
    elapsedMs: elapsed
  });

  return buildPriceIntelligenceResult(mergedRecords, opportunityQuantity, searchTerms);
}

async function searchPncpHistoricalPrices(
  searchTerms: PriceIntelligenceSearchTerms
): Promise<HistoricalPriceResult[]> {
  const query = searchTerms.keywords.slice(0, 6).join(" ");
  if (!query) return [];

  piLogger.info("Searching PNCP historical prices.", { query, uf: searchTerms.uf });

  const results: HistoricalPriceResult[] = [];
  const maxPages = 3;
  let enrichments = 0;
  const itemsCache = new Map<string, Promise<PncpPurchaseItem[]>>();
  const itemResultsCache = new Map<string, Promise<PncpPurchaseItemResult[]>>();
  const searchStartedAt = Date.now();
  const MAX_SEARCH_DURATION_MS = 25_000;

  for (let page = 1; page <= maxPages; page++) {
    let pageSucceeded = false;

    for (let attempt = 1; attempt <= PNCP_HISTORICAL_PAGE_RETRIES + 1; attempt += 1) {
      try {
        const response = await fetchRadarIntegratedSearchPage({
          query,
          somenteAbertas: false,
          selectedUfs: searchTerms.uf ? [searchTerms.uf] : [],
          selectedModalityIds: [],
          page,
          pageSize: 50
        });

        const items = response.items ?? [];
        if (items.length === 0) {
          pageSucceeded = true;
          break;
        }

        for (const item of items) {
          if (Date.now() - searchStartedAt > MAX_SEARCH_DURATION_MS) {
            piLogger.info("PNCP historical price search time limit reached.", { query, enrichments, resultsCount: results.length });
            break;
          }

          const mapped = mapPncpIntegratedItemToHistoricalResult(item, searchTerms);
          if (!mapped) continue;

          if (
            enrichments < MAX_PNCP_ITEM_ENRICHMENTS_PER_SEARCH &&
            mapped.homologatedUnitValue == null &&
            mapped.totalValue == null
          ) {
            const enriched = await enrichHistoricalRecordFromPncpItems(mapped, itemsCache, itemResultsCache);
            if (enriched.totalValue != null || enriched.homologatedUnitValue != null || enriched.quantity != null) {
              enrichments += 1;
            }
            results.push(enriched);
            continue;
          }

          results.push(mapped);
        }

        pageSucceeded = true;
        if (items.length < 50) break;
      } catch (error) {
        piLogger.warn("PNCP historical price search page failed.", { page, attempt, error });

        if (attempt <= PNCP_HISTORICAL_PAGE_RETRIES) {
          await delay(2000 * attempt);
          continue;
        }
      }
    }

    if (!pageSucceeded) {
      continue;
    }

    if (Date.now() - searchStartedAt > MAX_SEARCH_DURATION_MS) {
      piLogger.info("PNCP historical price search stopping early due to time limit.", { query, page });
      break;
    }

    // Delay between pages to avoid PNCP rate limiting
    if (page < maxPages) {
      await delay(1500);
    }
  }

  piLogger.info("PNCP historical price search completed.", {
    query,
    totalFound: results.length,
    pagesFetched: maxPages,
    elapsedMs: Date.now() - searchStartedAt
  });

  return results;
}

async function enrichHistoricalRecordFromPncpItems(
  record: HistoricalPriceResult,
  itemsCache: Map<string, Promise<PncpPurchaseItem[]>>,
  itemResultsCache: Map<string, Promise<PncpPurchaseItemResult[]>>
): Promise<HistoricalPriceResult> {
  const control = record.pncpControlNumber;
  if (!control) {
    return record;
  }

  const parsed = parseNumeroControlePncp(control);
  if (!parsed) {
    return record;
  }

  const cacheKey = `${parsed.cnpj}-${parsed.ano}-${parsed.sequencial}`;
  if (!itemsCache.has(cacheKey)) {
    itemsCache.set(cacheKey, fetchPncpPurchaseItems(parsed));
  }

  const items = await itemsCache.get(cacheKey);
  if (!items || items.length === 0) {
    return record;
  }

  const baseText = record.itemDescription ?? record.object ?? "";
  const scoredItems = items
    .map((item) => ({
      item,
      score: calculateSimilarity(item.descricao ?? item.informacaoComplementar ?? "", baseText)
    }))
    .sort((a, b) => b.score - a.score);

  const bestMatch = scoredItems[0];
  const matchedItem = bestMatch && bestMatch.score >= 0.08 ? bestMatch.item : null;

  const numericUnitValues = items
    .map((item) => parsePositiveFloatLike(item.valorUnitarioEstimado))
    .filter((value): value is number => typeof value === "number" && value > 0);
  const numericTotals = items
    .map((item) => parsePositiveFloatLike(item.valorTotal))
    .filter((value): value is number => typeof value === "number" && value > 0);
  const numericQuantities = items
    .map((item) => parsePositiveFloatLike(item.quantidade))
    .filter((value): value is number => typeof value === "number" && value > 0);

  const aggregateUnit = numericUnitValues.length > 0
    ? calculateMedian([...numericUnitValues].sort((a, b) => a - b))
    : null;
  const aggregateTotal = numericTotals.length > 0
    ? numericTotals.reduce((sum, value) => sum + value, 0)
    : null;
  const aggregateQuantity = numericQuantities.length > 0
    ? numericQuantities.reduce((sum, value) => sum + value, 0)
    : null;

  const chosenItem = matchedItem ?? scoredItems[0]?.item ?? null;

  if (!chosenItem && aggregateUnit == null && aggregateTotal == null) {
    return record;
  }

  const quantity = parsePositiveFloatLike(chosenItem?.quantidade);
  const estimatedUnit = parsePositiveFloatLike(chosenItem?.valorUnitarioEstimado);
  const totalValue = parsePositiveFloatLike(chosenItem?.valorTotal);

  const normalizedQuantity = quantity && quantity > 0 ? quantity : aggregateQuantity;
  const normalizedEstimatedUnit = estimatedUnit && estimatedUnit > 0 ? estimatedUnit : aggregateUnit;
  const normalizedTotal = totalValue && totalValue > 0 ? totalValue : aggregateTotal;

  let calculatedUnit = normalizedEstimatedUnit;
  if (!calculatedUnit && normalizedTotal && normalizedQuantity) {
    calculatedUnit = normalizedTotal / normalizedQuantity;
  }

  let resolvedSupplierName = record.supplierName;
  let resolvedSupplierCnpj = record.supplierCnpj;

  if (!resolvedSupplierName || !resolvedSupplierCnpj) {
    const itemNumberRaw = parsePositiveFloatLike(chosenItem?.numeroItem ?? null);
    const itemNumber =
      itemNumberRaw != null && Number.isFinite(itemNumberRaw) && itemNumberRaw > 0
        ? Math.trunc(itemNumberRaw)
        : null;

    if (itemNumber != null) {
      const resultCacheKey = `${parsed.cnpj}-${parsed.ano}-${parsed.sequencial}-${itemNumber}`;
      if (!itemResultsCache.has(resultCacheKey)) {
        itemResultsCache.set(resultCacheKey, fetchPncpPurchaseItemResults(parsed, itemNumber));
      }

      const itemResults = await itemResultsCache.get(resultCacheKey);
      const bestResult = itemResults?.find(
        (result) =>
          String(result.nomeRazaoSocialFornecedor ?? "").trim().length > 0 ||
          String(result.niFornecedor ?? "").trim().length > 0
      );

      if (bestResult) {
        resolvedSupplierName =
          String(bestResult.nomeRazaoSocialFornecedor ?? "").trim() ||
          String(bestResult.niFornecedor ?? "").trim() ||
          resolvedSupplierName;
        resolvedSupplierCnpj = String(bestResult.niFornecedor ?? "").trim() || resolvedSupplierCnpj;
      }
    }
  }

  return {
    ...record,
    itemDescription: record.itemDescription ?? chosenItem?.descricao ?? chosenItem?.informacaoComplementar ?? null,
    quantity: record.quantity ?? normalizedQuantity,
    unit: record.unit ?? chosenItem?.unidadeMedida ?? null,
    estimatedUnitValue: record.estimatedUnitValue ?? normalizedEstimatedUnit,
    homologatedUnitValue: record.homologatedUnitValue ?? calculatedUnit,
    totalValue: record.totalValue ?? normalizedTotal,
    supplierName: resolvedSupplierName,
    supplierCnpj: resolvedSupplierCnpj,
    catmatCode: record.catmatCode ?? (chosenItem?.materialOuServico === "M" ? String(chosenItem.catalogoCodigoItem ?? "") || null : null),
    catserCode: record.catserCode ?? (chosenItem?.materialOuServico === "S" ? String(chosenItem.catalogoCodigoItem ?? "") || null : null)
  };
}

async function searchComprasGovHistoricalPrices(
  searchTerms: PriceIntelligenceSearchTerms
): Promise<HistoricalPriceResult[]> {
  if (!serverEnv.ENABLE_COMPRASGOV_CONNECTOR) {
    piLogger.info("ComprasGov connector is disabled.", { flag: "ENABLE_COMPRASGOV_CONNECTOR" });
    return [];
  }

  const query = searchTerms.keywords.slice(0, 6).join(" ");
  if (!query && !searchTerms.catmatCode && !searchTerms.catserCode) {
    piLogger.info("ComprasGov search skipped: no query terms or catalog codes.", { searchTerms });
    return [];
  }

  piLogger.info("Searching ComprasGov historical prices.", {
    query,
    catmat: searchTerms.catmatCode,
    catser: searchTerms.catserCode
  });

  const results: HistoricalPriceResult[] = [];
  let rawRecords = 0;
  let acceptedRecords = 0;
  let rejectedRecords = 0;

  try {
    const { ComprasGovProvider } = await import(
      "@/server/services/pricing/providers/comprasgov.provider"
    );

    const provider = new ComprasGovProvider();
    const providerResults = await provider.searchPrices(
      {
        userId: "price-intelligence",
        analysisId: "price-intelligence",
        editalItemId: "price-intelligence",
        query,
        normalizedDescription: query,
        catmat: searchTerms.catmatCode ?? undefined,
        catser: searchTerms.catserCode ?? undefined,
        extractedAttributes: {
          category: null,
          brand: null,
          model: null,
          processor: null,
          ram: null,
          storage: null,
          screenSize: null,
          voltage: null,
          capacity: null,
          speed: null,
          interface: null
        },
        bannedTerms: [],
        requiredTerms: []
      },
      { timeoutMs: 12_000 }
    );

    rawRecords = providerResults.length;

    for (const ref of providerResults) {
      const meta = ref.metadata as Record<string, unknown> | undefined;
      const similarity = calculateSimilarity(
        ref.normalizedTitle ?? ref.title ?? "",
        searchTerms.keywords.join(" ")
      );

      const unitValue = ref.priceCents != null ? ref.priceCents / 100 : null;
      const description = ref.title ?? query;
      let rejectionReason: string | null = null;
      let valid = true;

      if (!description || description.trim().length < 5) {
        rejectionReason = "Sem descricao valida do item";
        valid = false;
      } else if (unitValue == null || unitValue <= 0) {
        rejectionReason = "Sem valor unitario homologado valido";
        valid = false;
      } else if (similarity < 0.05 && searchTerms.keywords.length >= 3) {
        rejectionReason = "Baixa similaridade textual";
        valid = false;
      }

      const record: HistoricalPriceResult = {
        source: "COMPRAS_GOV",
        sourceUrl: null,
        procurementId: (meta?.purchaseId as string) ?? null,
        pncpControlNumber: null,
        agencyName: (meta?.agency as string) ?? null,
        agencyCnpj: null,
        unitCode: (meta?.unitCode as string) ?? (meta?.uasg as string) ?? null,
        unitName: (meta?.unitName as string) ?? null,
        city: (meta?.city as string) ?? null,
        state: (meta?.state as string) ?? null,
        modality: null,
        object: description,
        itemDescription: description,
        catmatCode: meta?.catmat ? String(meta.catmat) : null,
        catserCode: null,
        quantity: null,
        unit: null,
        estimatedUnitValue: null,
        homologatedUnitValue: unitValue,
        totalValue: null,
        supplierName: ref.seller ?? null,
        supplierCnpj: (meta?.supplierDocument as string) ?? null,
        resultDate: ref.capturedAt instanceof Date ? ref.capturedAt.toISOString() : null,
        homologationDate: ref.capturedAt instanceof Date ? ref.capturedAt.toISOString() : null,
        publicationDate: null,
        similarityScore: similarity,
        usedInCalculation: valid,
        rejectionReason
      };

      if (valid) {
        acceptedRecords++;
      } else {
        rejectedRecords++;
      }

      results.push(record);
    }

    piLogger.info("ComprasGov historical price search completed.", {
      query,
      rawRecords,
      acceptedRecords,
      rejectedRecords,
      reasons: results.filter(r => r.rejectionReason).map(r => r.rejectionReason)
    });
  } catch (error) {
    piLogger.warn("ComprasGov historical price search failed.", { error });
  }

  return results;
}

function mapPncpIntegratedItemToHistoricalResult(
  item: PncpIntegratedSearchItem,
  searchTerms: PriceIntelligenceSearchTerms
): HistoricalPriceResult | null {
  const controlNumber = String(item.numero_controle_pncp ?? "").trim();
  if (!controlNumber) return null;

  const value = parsePositiveFloatLike(item.valor_global);

  const similarity = calculateSimilarity(
    item.description ?? "",
    searchTerms.keywords.join(" ")
  );

  return {
    source: "PNCP",
    sourceUrl: buildPncpOpportunityUrl(controlNumber) ?? buildPncpSearchItemUrl(item.item_url) ?? `https://pncp.gov.br/app/editais`,
    procurementId: item.numero?.toString() ?? null,
    pncpControlNumber: controlNumber,
    agencyName: item.orgao_nome ?? null,
    agencyCnpj: item.orgao_cnpj?.toString() ?? null,
    unitCode: item.unidade_codigo?.toString() ?? null,
    unitName: item.unidade_nome ?? null,
    city: item.municipio_nome ?? null,
    state: item.uf ?? null,
    modality: item.modalidade_licitacao_nome ?? null,
    object: item.description ?? null,
    itemDescription: item.description ?? null,
    catmatCode: null,
    catserCode: null,
    quantity: null,
    unit: null,
    estimatedUnitValue: null,
    homologatedUnitValue: null,
    totalValue: value,
    supplierName: null,
    supplierCnpj: null,
    resultDate: null,
    homologationDate: item.data_atualizacao_pncp ?? null,
    publicationDate: item.data_publicacao_pncp ?? null,
    similarityScore: similarity
  };
}

export function calculateProbableBudget(
  records: HistoricalPriceResult[],
  currentQuantity?: number | null
): {
  probableUnitPrice: number | null;
  probableTotalValue: number | null;
  medianPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  p25: number | null;
  p75: number | null;
  confidence: "ALTA" | "MEDIA" | "BAIXA" | "INSUFICIENTE";
  recordCount: number;
  discardedOutliers: number;
} {
  for (const record of records) {
    record.usedInCalculation = false;
    record.rejectionReason = null;
  }

  const now = new Date();
  const minDate = new Date(now);
  minDate.setMonth(minDate.getMonth() - DEFAULT_PRICE_LOOKBACK_MONTHS);

  if (records.length === 0) {
    return {
      probableUnitPrice: null,
      probableTotalValue: null,
      medianPrice: null,
      minPrice: null,
      maxPrice: null,
      p25: null,
      p75: null,
      confidence: "INSUFICIENTE",
      recordCount: 0,
      discardedOutliers: 0
    };
  }

  const withValidPrice = records.filter((r) => {
    const refDateRaw = r.homologationDate ?? r.resultDate ?? r.publicationDate;
    if (refDateRaw) {
      const refDate = new Date(refDateRaw);
      if (Number.isFinite(refDate.getTime()) && refDate < minDate) {
        r.rejectionReason = `Fora da janela temporal (${DEFAULT_PRICE_LOOKBACK_MONTHS} meses)`;
        return false;
      }
    }

    const hasUnitPrice = typeof r.homologatedUnitValue === "number" && r.homologatedUnitValue > 0;
    const hasCalculablePrice = typeof r.totalValue === "number" && r.totalValue > 0 && typeof r.quantity === "number" && r.quantity > 0;
    const hasGlobalValueProxy = typeof r.totalValue === "number" && r.totalValue > 0;

    if (!hasUnitPrice && !hasCalculablePrice && !hasGlobalValueProxy) {
      r.rejectionReason = "Sem valor unitario ou total/quantidade para calculo";
      return false;
    }

    if (!(r.itemDescription || r.object) || ((r.itemDescription ?? r.object ?? "").trim().length < 5)) {
      r.rejectionReason = "Sem descricao valida do item";
      return false;
    }

    if (r.similarityScore != null && r.similarityScore < 0.03) {
      r.rejectionReason = "Baixa similaridade textual";
      return false;
    }

    r.usedInCalculation = true;

    if (!hasUnitPrice && hasCalculablePrice) {
      r.homologatedUnitValue = (r.totalValue as number) / (r.quantity as number);
      r.rejectionReason = null;
    } else if (!hasUnitPrice && !hasCalculablePrice && hasGlobalValueProxy) {
      // Em boa parte do PNCP historico, apenas valor global e retornado.
      // Usamos esse valor como proxy unitario para nao descartar toda a serie.
      r.homologatedUnitValue = r.totalValue as number;
      r.rejectionReason = "Valor global usado como proxy";
    }

    return true;
  });

  if (withValidPrice.length === 0) {
    return {
      probableUnitPrice: null,
      probableTotalValue: null,
      medianPrice: null,
      minPrice: null,
      maxPrice: null,
      p25: null,
      p75: null,
      confidence: "INSUFICIENTE",
      recordCount: records.length,
      discardedOutliers: 0
    };
  }

  const values = withValidPrice.map((r) => r.homologatedUnitValue!);
  const { clean, outliers } = detectOutliers(values);

  for (const record of withValidPrice) {
    if (record.homologatedUnitValue && outliers.has(record.homologatedUnitValue)) {
      record.usedInCalculation = false;
      record.rejectionReason = "Outlier estatistico (IQR)";
    }
  }

  const effectiveValues = clean.length >= 3 ? clean : values;
  const sorted = [...effectiveValues].sort((a, b) => a - b);
  const median = calculateMedian(sorted);
  const p25 = calculatePercentile(sorted, 25);
  const p75 = calculatePercentile(sorted, 75);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];

  let confidence: "ALTA" | "MEDIA" | "BAIXA";
  if (records.length >= 15 && clean.length >= 8) {
    confidence = "ALTA";
  } else if (records.length >= 6 && clean.length >= 4) {
    confidence = "MEDIA";
  } else {
    confidence = "BAIXA";
  }

  const quantity = typeof currentQuantity === "number" && currentQuantity > 0 ? currentQuantity : 1;
  const probableTotalValue = median != null ? median * quantity : null;

  return {
    probableUnitPrice: median,
    probableTotalValue,
    medianPrice: median,
    minPrice: min,
    maxPrice: max,
    p25,
    p75,
    confidence,
    recordCount: records.length,
    discardedOutliers: outliers.size
  };
}

function calculateMedian(sorted: number[]) {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function calculatePercentile(sorted: number[], percentile: number) {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const index = (percentile / 100) * (sorted.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

function catmatConfidenceSummary(searchTerms: PriceIntelligenceSearchTerms): string {
  const hasCatmat = Boolean(searchTerms.catmatCode);
  const hasCatser = Boolean(searchTerms.catserCode);

  if (!hasCatmat && !hasCatser) {
    return "Sem CATMAT/CATSER confiável. A estimativa usa apenas registros históricos com menor confiança.";
  }

  if (hasCatmat || hasCatser) {
    const code = searchTerms.catmatCode || searchTerms.catserCode;
    const type = searchTerms.catmatCode ? "CATMAT" : "CATSER";
    return `Orçamento provável calculado com ${type} inferido com alta confiança (código ${code}).`;
  }

  return "";
}

export function generatePriceIntelligenceSummary(
  result: PriceIntelligenceResult,
  searchTerms: PriceIntelligenceSearchTerms
) {
  if (result.confidence === "INSUFICIENTE" || result.recordCount < 3) {
    const catmatNote = catmatConfidenceSummary(searchTerms);
    if (catmatNote) return catmatNote;
    return "Nao ha base historica suficiente para estimar o orcamento provavel com seguranca.";
  }

  const unitPrice = result.probableUnitPrice;
  const totalPrice = result.probableTotalValue;
  const min = result.minPrice;
  const max = result.maxPrice;

  const formatBRL = (value: number | null) => {
    if (value == null) return "N/D";
    return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
  };

  const confidenceLabel =
    result.confidence === "ALTA" ? "solida" :
    result.confidence === "MEDIA" ? "razoavel" : "limitada";

  const supplierMention = result.bestSupplier
    ? ` O fornecedor vencedor no registro mais semelhante foi ${result.bestSupplier}.`
    : "";

  const sourceInfo = result.hasMixedSources
    ? ` Fonte: registros PNCP e ComprasGov.`
    : result.calculationSources.length > 0
      ? ` Fonte: registros ${result.calculationSources.join(", ")}.`
      : "";

  const usageInfo = result.totalRecordsRejected > 0
    ? ` ${result.totalRecordsUsed} registros usados no calculo (${result.totalRecordsRejected} descartados).`
    : "";

  const catmatNote = catmatConfidenceSummary(searchTerms);
  const catmatInfo = catmatNote ? ` ${catmatNote}` : "";

  if (unitPrice && min && max) {
    return (
      `Orcamento nao divulgado pelo orgao. Com base em ${result.totalRecordsFound} compras publicas semelhantes, ` +
      `o preco provavel por unidade esta entre ${formatBRL(min)} e ${formatBRL(max)}. ` +
      `A mediana historica e ${formatBRL(unitPrice)}. ` +
      `Para disputar com seguranca, recomenda-se simular proposta abaixo de ${formatBRL(unitPrice)}, ` +
      `desde que preserve margem. Confianca da estimativa: ${confidenceLabel}.` +
      sourceInfo + usageInfo +
      supplierMention +
      catmatInfo
    );
  }

  return (
    `Orcamento nao divulgado pelo orgao. Com base em ${result.totalRecordsFound} compras publicas semelhantes, ` +
    `o valor total provavel e ${formatBRL(totalPrice)}. ` +
    `Confianca da estimativa: ${confidenceLabel}.` +
    sourceInfo + usageInfo +
    supplierMention +
    catmatInfo
  );
}

function dedupeAndMergeRecords(records: HistoricalPriceResult[]) {
  const map = new Map<string, HistoricalPriceResult>();

  for (const record of records) {
    const key = record.pncpControlNumber ? `pncp:${record.pncpControlNumber}` : record.id ?? JSON.stringify(record);

    const existing = map.get(key);
    if (!existing || (record.similarityScore > (existing.similarityScore ?? 0))) {
      map.set(key, { ...existing, ...record });
    }
  }

  return [...map.values()];
}

function rankRecords(records: HistoricalPriceResult[], searchTerms: PriceIntelligenceSearchTerms) {
  const now = new Date();
  const twoYearsAgo = new Date(now);
  twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
  const threeYearsAgo = new Date(now);
  threeYearsAgo.setFullYear(threeYearsAgo.getFullYear() - 3);

  return records
    .map((record) => {
      let score = 0;

      if (searchTerms.catmatCode && record.catmatCode === searchTerms.catmatCode) {
        score += 40;
      }
      if (searchTerms.catserCode && record.catserCode === searchTerms.catserCode) {
        score += 40;
      }

      if (searchTerms.agencyCnpj && record.agencyCnpj === searchTerms.agencyCnpj) {
        score += 30;
      }

      if (searchTerms.unitCode && record.unitCode === searchTerms.unitCode) {
        score += 35;
      }

      if (!searchTerms.unitCode && searchTerms.unitName && record.unitName && normalizeItemDescription(record.unitName) === normalizeItemDescription(searchTerms.unitName)) {
        score += 25;
      }

      if (searchTerms.city && record.city && normalizeItemDescription(record.city) === normalizeItemDescription(searchTerms.city)) {
        score += 12;
      }

      if (searchTerms.uf && record.state === searchTerms.uf) {
        score += 15;
      }

      if (searchTerms.modality && record.modality === searchTerms.modality) {
        score += 10;
      }

      score += Math.round((record.similarityScore ?? 0) * 60);

      if (record.homologationDate) {
        const date = new Date(record.homologationDate);
        if (date >= twoYearsAgo) {
          score += 25;
        } else if (date >= threeYearsAgo) {
          score += 10;
        } else {
          score -= 10;
        }
      }

      if (typeof record.homologatedUnitValue === "number" && record.homologatedUnitValue > 0) {
        score += 20;
      }

      record.similarityScore = score;
      return record;
    })
    .sort((a, b) => (b.similarityScore ?? 0) - (a.similarityScore ?? 0));
}

function calculateScopeBenchmark(label: string, records: HistoricalPriceResult[]): PriceScopeBenchmark | null {
  const prices = records
    .filter((record) => record.usedInCalculation === true)
    .map((record) => record.homologatedUnitValue)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value) && value > 0);

  if (prices.length === 0) {
    return null;
  }

  const sorted = [...prices].sort((a, b) => a - b);
  const median = calculateMedian(sorted);
  const avg = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;

  return {
    label,
    recordCount: sorted.length,
    medianUnitPrice: median,
    averageUnitPrice: Number(avg.toFixed(2)),
    minUnitPrice: sorted[0],
    maxUnitPrice: sorted[sorted.length - 1]
  };
}

function buildScopeBenchmarks(
  ranked: HistoricalPriceResult[],
  searchTerms: PriceIntelligenceSearchTerms
): PriceScopeBenchmarks {
  const sameUnitRecords = ranked.filter((record) => {
    if (searchTerms.unitCode && record.unitCode) {
      return record.unitCode === searchTerms.unitCode;
    }

    if (!searchTerms.unitCode && searchTerms.unitName && record.unitName) {
      return normalizeItemDescription(record.unitName) === normalizeItemDescription(searchTerms.unitName);
    }

    return false;
  });

  const sameAgencyRecords = ranked.filter((record) => {
    if (searchTerms.agencyCnpj && record.agencyCnpj) {
      return record.agencyCnpj === searchTerms.agencyCnpj;
    }

    if (!searchTerms.agencyCnpj && searchTerms.agencyName && record.agencyName) {
      return normalizeItemDescription(record.agencyName) === normalizeItemDescription(searchTerms.agencyName);
    }

    return false;
  });

  const sameCityRecords = ranked.filter((record) => {
    if (!searchTerms.city || !record.city) return false;
    return normalizeItemDescription(record.city) === normalizeItemDescription(searchTerms.city);
  });

  const sameUfRecords = ranked.filter((record) => {
    if (!searchTerms.uf || !record.state) return false;
    return String(record.state).toUpperCase() === String(searchTerms.uf).toUpperCase();
  });

  return {
    sameUnit: calculateScopeBenchmark("Mesma unidade/UASG", sameUnitRecords),
    sameAgency: calculateScopeBenchmark("Mesmo órgão", sameAgencyRecords),
    sameCity: calculateScopeBenchmark("Mesmo município", sameCityRecords),
    sameUf: calculateScopeBenchmark("Mesma UF", sameUfRecords)
  };
}

function selectPreferredScopeRecords(
  ranked: HistoricalPriceResult[],
  searchTerms: PriceIntelligenceSearchTerms
) {
  const sameUnit = ranked.filter((record) => {
    if (searchTerms.unitCode && record.unitCode) {
      return record.unitCode === searchTerms.unitCode;
    }
    if (!searchTerms.unitCode && searchTerms.unitName && record.unitName) {
      return normalizeItemDescription(record.unitName) === normalizeItemDescription(searchTerms.unitName);
    }
    return false;
  });

  if (sameUnit.length >= 4) {
    return { scopeLabel: "Mesma unidade/UASG", records: sameUnit };
  }

  const sameAgency = ranked.filter((record) => {
    if (searchTerms.agencyCnpj && record.agencyCnpj) {
      return record.agencyCnpj === searchTerms.agencyCnpj;
    }
    if (!searchTerms.agencyCnpj && searchTerms.agencyName && record.agencyName) {
      return normalizeItemDescription(record.agencyName) === normalizeItemDescription(searchTerms.agencyName);
    }
    return false;
  });

  if (sameAgency.length >= 4) {
    return { scopeLabel: "Mesmo órgão", records: sameAgency };
  }

  const sameCity = ranked.filter((record) => {
    if (!searchTerms.city || !record.city) return false;
    return normalizeItemDescription(record.city) === normalizeItemDescription(searchTerms.city);
  });

  if (sameCity.length >= 4) {
    return { scopeLabel: "Mesmo município", records: sameCity };
  }

  const sameUf = ranked.filter((record) => {
    if (!searchTerms.uf || !record.state) return false;
    return String(record.state).toUpperCase() === String(searchTerms.uf).toUpperCase();
  });

  if (sameUf.length >= 4) {
    return { scopeLabel: "Mesma UF", records: sameUf };
  }

  return { scopeLabel: "Base geral", records: ranked };
}

function buildPriceIntelligenceResult(
  records: HistoricalPriceResult[],
  opportunityQuantity?: number | null,
  searchTerms?: PriceIntelligenceSearchTerms
): PriceIntelligenceResult {
  const emptyBreakdown: SourceBreakdown = {};

  if (records.length === 0) {
    return {
      status: "not_informed",
      opportunityEstimatedValue: null,
      probableUnitPrice: null,
      probableTotalValue: null,
      confidence: "INSUFICIENTE",
      recordCount: 0,
      medianPrice: null,
      minPrice: null,
      maxPrice: null,
      p25: null,
      p75: null,
      lastSimilarPurchase: null,
      bestMatchingAgency: null,
      bestSupplier: null,
      records: [],
      summary: "Nao ha base historica suficiente para estimar o orcamento provavel com seguranca.",
      discardedOutliers: 0,
      sourceBreakdown: emptyBreakdown,
      totalRecordsFound: 0,
      totalRecordsUsed: 0,
      totalRecordsRejected: 0,
      calculationSources: [],
      hasMixedSources: false,
      scopeBenchmarks: {
        sameUnit: null,
        sameAgency: null,
        sameCity: null,
        sameUf: null
      },
      calculationScopeLabel: null
    };
  }

  const ranked = searchTerms ? rankRecords(records, searchTerms) : records;
  const preferredScope = searchTerms
    ? selectPreferredScopeRecords(ranked, searchTerms)
    : { scopeLabel: "Base geral", records: ranked };
  const budget = calculateProbableBudget(preferredScope.records, opportunityQuantity);

  const best = ranked[0];
  const lastSimilarPurchase = best ? {
    date: best.homologationDate,
    agency: best.agencyName,
    price: best.homologatedUnitValue ?? best.totalValue,
    supplier: best.supplierName
  } : null;

  const agencyCounts = new Map<string, number>();
  for (const record of ranked) {
    if (record.agencyName) {
      agencyCounts.set(record.agencyName, (agencyCounts.get(record.agencyName) ?? 0) + 1);
    }
  }
  let bestMatchingAgency: string | null = null;
  let maxCount = 0;
  for (const [agency, count] of agencyCounts) {
    if (count > maxCount) {
      maxCount = count;
      bestMatchingAgency = agency;
    }
  }

  const withSupplier = ranked.filter((r) => r.supplierName);
  const bestSupplier = withSupplier.length > 0
    ? withSupplier.sort((a, b) => (b.similarityScore ?? 0) - (a.similarityScore ?? 0))[0].supplierName
    : null;

  const sourceBreakdown: SourceBreakdown = {};
  let totalUsed = 0;
  let totalRejected = 0;

  for (const record of ranked) {
    const source = record.source || "DESCONHECIDO";
    if (!sourceBreakdown[source]) {
      sourceBreakdown[source] = { total: 0, usedForCalculation: 0, rejected: 0 };
    }
    sourceBreakdown[source].total++;

    if (record.usedInCalculation === true) {
      sourceBreakdown[source].usedForCalculation++;
      totalUsed++;
    } else {
      sourceBreakdown[source].rejected++;
      totalRejected++;
    }
  }

  const calculationSources = Object.entries(sourceBreakdown)
    .filter(([, stats]) => stats.usedForCalculation > 0)
    .map(([source]) => source);

  const hasMixedSources = calculationSources.length > 1;

  const result: PriceIntelligenceResult = {
    status: "not_informed",
    opportunityEstimatedValue: null,
    probableUnitPrice: budget.probableUnitPrice,
    probableTotalValue: budget.probableTotalValue,
    confidence: budget.confidence,
    recordCount: budget.recordCount,
    medianPrice: budget.medianPrice,
    minPrice: budget.minPrice,
    maxPrice: budget.maxPrice,
    p25: budget.p25,
    p75: budget.p75,
    lastSimilarPurchase,
    bestMatchingAgency,
    bestSupplier,
    records: ranked,
    summary: "",
    discardedOutliers: budget.discardedOutliers,
    sourceBreakdown,
    totalRecordsFound: ranked.length,
    totalRecordsUsed: totalUsed,
    totalRecordsRejected: totalRejected,
    calculationSources,
    hasMixedSources,
    calculationScopeLabel: preferredScope.scopeLabel,
    scopeBenchmarks: searchTerms
      ? buildScopeBenchmarks(ranked, searchTerms)
      : {
          sameUnit: null,
          sameAgency: null,
          sameCity: null,
          sameUf: null
        }
  };

  result.summary = generatePriceIntelligenceSummary(result, searchTerms ?? { keywords: [] });

  return result;
}

async function persistHistoricalPriceRecords(records: HistoricalPriceResult[], signature: string) {
  const chunkSize = 40;

  for (let index = 0; index < records.length; index += chunkSize) {
    const chunk = records.slice(index, index + chunkSize);

    await prisma.$transaction(
      chunk.map((record) => {
        const key = record.pncpControlNumber ?? record.procurementId ?? record.id ?? `${signature}:${index}`;
        return prisma.historicalPriceRecord.upsert({
          where: { id: key.slice(0, 25) },
          update: {
            source: record.source as any,
            sourceUrl: record.sourceUrl,
            procurementId: record.procurementId,
            pncpControlNumber: record.pncpControlNumber,
            agencyName: record.agencyName,
            agencyCnpj: record.agencyCnpj,
            city: record.city,
            state: record.state,
            modality: record.modality,
            object: record.object,
            itemDescription: record.itemDescription,
            normalizedItemDescription: normalizeItemDescription(record.itemDescription),
            catmatCode: record.catmatCode,
            catserCode: record.catserCode,
            quantity: record.quantity,
            unit: record.unit,
            estimatedUnitValue: record.estimatedUnitValue,
            homologatedUnitValue: record.homologatedUnitValue,
            totalValue: record.totalValue,
            supplierName: record.supplierName,
            supplierCnpj: record.supplierCnpj,
            resultDate: record.resultDate ? new Date(record.resultDate) : undefined,
            homologationDate: record.homologationDate ? new Date(record.homologationDate) : undefined,
            publicationDate: record.publicationDate ? new Date(record.publicationDate) : undefined,
            similarityScore: record.similarityScore,
            itemSignature: signature
          },
          create: {
            id: key.slice(0, 25),
            source: record.source as any,
            sourceUrl: record.sourceUrl,
            procurementId: record.procurementId,
            pncpControlNumber: record.pncpControlNumber,
            agencyName: record.agencyName,
            agencyCnpj: record.agencyCnpj,
            city: record.city,
            state: record.state,
            modality: record.modality,
            object: record.object,
            itemDescription: record.itemDescription,
            normalizedItemDescription: normalizeItemDescription(record.itemDescription),
            catmatCode: record.catmatCode,
            catserCode: record.catserCode,
            quantity: record.quantity,
            unit: record.unit,
            estimatedUnitValue: record.estimatedUnitValue,
            homologatedUnitValue: record.homologatedUnitValue,
            totalValue: record.totalValue,
            supplierName: record.supplierName,
            supplierCnpj: record.supplierCnpj,
            resultDate: record.resultDate ? new Date(record.resultDate) : null,
            homologationDate: record.homologationDate ? new Date(record.homologationDate) : null,
            publicationDate: record.publicationDate ? new Date(record.publicationDate) : null,
            similarityScore: record.similarityScore,
            itemSignature: signature
          }
        });
      })
    );
  }
}

function parsePositiveFloatLike(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string") {
    const compact = value.trim().replace(/\s+/g, "");
    const normalized = compact
      .replace(/[Rr]\$/g, "")
      .replace(/[^0-9,.-]/g, "");

    let candidate = normalized;
    const hasComma = normalized.includes(",");
    const hasDot = normalized.includes(".");

    if (hasComma && hasDot) {
      // Ex.: 2.345,67 -> 2345.67
      candidate = normalized.replace(/\./g, "").replace(",", ".");
    } else if (hasComma) {
      candidate = normalized.replace(",", ".");
    }

    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  if (typeof value === "bigint") {
    return Number(value);
  }
  return null;
}

function mapRecordToResult(record: any): HistoricalPriceResult {
  return {
    id: record.id,
    source: record.source,
    sourceUrl: record.sourceUrl,
    procurementId: record.procurementId,
    pncpControlNumber: record.pncpControlNumber,
    agencyName: record.agencyName,
    agencyCnpj: record.agencyCnpj,
    unitCode: null,
    unitName: null,
    city: record.city,
    state: record.state,
    modality: record.modality,
    object: record.object,
    itemDescription: record.itemDescription,
    catmatCode: record.catmatCode,
    catserCode: record.catserCode,
    quantity: record.quantity ? Number(record.quantity) : null,
    unit: record.unit,
    estimatedUnitValue: record.estimatedUnitValue ? Number(record.estimatedUnitValue) : null,
    homologatedUnitValue: record.homologatedUnitValue ? Number(record.homologatedUnitValue) : null,
    totalValue: record.totalValue ? Number(record.totalValue) : null,
    supplierName: record.supplierName,
    supplierCnpj: record.supplierCnpj,
    resultDate: record.resultDate ? new Date(record.resultDate).toISOString() : null,
    homologationDate: record.homologationDate ? new Date(record.homologationDate).toISOString() : null,
    publicationDate: record.publicationDate ? new Date(record.publicationDate).toISOString() : null,
    similarityScore: record.similarityScore ? Number(record.similarityScore) : 0
  };
}

async function enrichSuppliersForCachedRecords(records: HistoricalPriceResult[]) {
  const needsEnrichment = records.filter(
    (record) =>
      record.source === "PNCP" &&
      (!record.supplierName || String(record.supplierName).trim().length === 0)
  );

  if (needsEnrichment.length === 0) {
    return records;
  }

  const itemsCache = new Map<string, Promise<PncpPurchaseItem[]>>();
  const itemResultsCache = new Map<string, Promise<PncpPurchaseItemResult[]>>();
  const enrichedMap = new Map<string, HistoricalPriceResult>();

  for (const record of needsEnrichment.slice(0, MAX_PNCP_SUPPLIER_ENRICHMENTS_ON_CACHE_HIT)) {
    const enriched = await enrichHistoricalRecordFromPncpItems(record, itemsCache, itemResultsCache);
    const key = record.pncpControlNumber ?? record.id ?? `${record.procurementId ?? ""}-${record.publicationDate ?? ""}`;
    enrichedMap.set(key, enriched);
  }

  return records.map((record) => {
    const key = record.pncpControlNumber ?? record.id ?? `${record.procurementId ?? ""}-${record.publicationDate ?? ""}`;
    return enrichedMap.get(key) ?? record;
  });
}
