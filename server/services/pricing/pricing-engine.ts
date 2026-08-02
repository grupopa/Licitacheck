import type {
  EditalItem,
  PriceSourceGroup,
  PricingJobStatus,
  Prisma
} from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import { calculatePricingScenario } from "@/server/services/pricing/pricing-calculator";
import { evaluatePriceMatch } from "@/server/services/pricing/matching-engine";
import { buildNormalizedItemInput } from "@/server/services/pricing/normalization";
import { ComprasGovProvider } from "@/server/services/pricing/providers/comprasgov.provider";
import { InternalHistoryProvider } from "@/server/services/pricing/providers/internal-history.provider";
import { ManualQuoteProvider } from "@/server/services/pricing/providers/manual-quote.provider";
import { PNCPHistoricalProvider } from "@/server/services/pricing/providers/pncp-historical.provider";
import { RetailPriceProvider } from "@/server/services/pricing/providers/retail/retail.provider";
import type {
  BidPricingScenarioView,
  EditalItemPricingView,
  PriceReferenceView,
  PriceSuggestionGroupView,
  PricingJobSummary,
  PricingProvider,
  PricingProviderSearchInput,
  ProviderPriceReference,
  SuggestionGroupStats
} from "@/server/services/pricing/types";

const pricingLogger = logger.child({
  scope: "pricing-engine"
});

const PRICING_JOB_MAX_ATTEMPTS = Math.min(
  Math.max(Number(process.env.PRICING_JOB_MAX_ATTEMPTS ?? "3"), 1),
  8
);
const PRICING_PROVIDER_TIMEOUT_MS = Math.min(
  Math.max(Number(process.env.PRICING_PROVIDER_TIMEOUT_MS ?? "12000"), 3000),
  60000
);
const PRICING_WORKER_BATCH_SIZE = Math.min(
  Math.max(Number(process.env.PRICING_WORKER_BATCH_SIZE ?? "4"), 1),
  20
);
const PRICING_ITEM_CONCURRENCY = Math.min(
  Math.max(Number(process.env.PRICING_ITEM_CONCURRENCY ?? "2"), 1),
  6
);
const PRICING_RETRY_BASE_DELAY_MS = Math.min(
  Math.max(Number(process.env.PRICING_RETRY_BASE_DELAY_MS ?? "30000"), 1000),
  15 * 60 * 1000
);

type ClaimedPricingJob = {
  id: string;
  userId: string;
  analysisId: string;
  editalItemId: string | null;
  status: "QUEUED" | "RETRY";
  attemptCount: number;
  maxAttempts: number;
};

type PncpApiItem = {
  numeroItem?: number | string | null;
  descricao?: string | null;
  quantidade?: number | string | null;
  unidadeMedida?: string | null;
  valorUnitarioEstimado?: number | string | null;
  valorTotal?: number | string | null;
  informacaoComplementar?: string | null;
  codigoItemCatalogo?: string | number | null;
  codigoCatmat?: string | number | null;
  codigoCatser?: string | number | null;
};

const providerInstances: PricingProvider[] = [
  new ManualQuoteProvider(),
  new RetailPriceProvider(),
  new ComprasGovProvider(),
  new PNCPHistoricalProvider(),
  new InternalHistoryProvider()
];

function parseMoneyToCents(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value * 100);
  }

  if (typeof value !== "string") {
    return null;
  }

  const cleaned = value
    .replace(/[Rr]\$/g, "")
    .replace(/\./g, "")
    .replace(",", ".")
    .replace(/[^0-9.-]/g, "");

  if (!cleaned) {
    return null;
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : null;
}

function parseQuantity(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const cleaned = value.replace(/\./g, "").replace(",", ".");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function compactSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

type AnalysisIngestionSnapshot = {
  id: string;
  userId: string;
  caseName: string;
  agency: string;
  sessionDate: Date;
  sourceReferences: Prisma.JsonValue | null;
  opportunityAssessment: {
    procurementObject: string | null;
    itemsSnapshot: Prisma.JsonValue | null;
    estimatedTotalValueCents: number | null;
  } | null;
};

function parsePncpControlNumber(controlNumber: string) {
  const match = controlNumber.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);

  if (!match) {
    return null;
  }

  return {
    cnpj: match[1],
    sequencialCompra: Number(match[2]),
    anoCompra: match[3]
  };
}

function extractPncpControlFromAnalysis(analysis: AnalysisIngestionSnapshot) {
  if (!Array.isArray(analysis.sourceReferences)) {
    return null;
  }

  for (const entry of analysis.sourceReferences) {
    if (!entry || typeof entry !== "object") {
      continue;
    }

    const record = entry as Record<string, unknown>;
    const candidates = [record.url, record.documentUrl]
      .map((value) => (typeof value === "string" ? value : ""))
      .filter(Boolean);

    for (const candidate of candidates) {
      const match = candidate.match(/\b(\d{14}-1-\d+\/\d{4})\b/);
      if (match?.[1]) {
        return match[1];
      }
    }
  }

  return null;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string) {
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(
        new AppError({
          message: `${label} excedeu o tempo limite.`,
          code: "PRICING_PROVIDER_TIMEOUT",
          statusCode: 504,
          exposeMessage: false
        })
      );
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timeout);
        resolve(value);
      })
      .catch((error) => {
        clearTimeout(timeout);
        reject(error);
      });
  });
}

async function safeProviderSearch(
  provider: PricingProvider,
  input: PricingProviderSearchInput
) {
  try {
    return await withTimeout(
      provider.searchPrices(input, {
        timeoutMs: PRICING_PROVIDER_TIMEOUT_MS
      }),
      PRICING_PROVIDER_TIMEOUT_MS,
      provider.sourceGroup
    );
  } catch (error) {
    pricingLogger.warn("Pricing provider failed.", {
      provider: provider.sourceGroup,
      editalItemId: input.editalItemId,
      error
    });
    return [] as ProviderPriceReference[];
  }
}

function median(values: number[]) {
  if (values.length === 0) {
    return null;
  }

  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);

  if (sorted.length % 2 === 0) {
    return Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
  }

  return sorted[middle] ?? null;
}

function average(values: number[]) {
  if (values.length === 0) {
    return null;
  }

  return Math.round(values.reduce((sum, current) => sum + current, 0) / values.length);
}

function resolveGroupPurpose(sourceGroup: PriceSourceGroup) {
  switch (sourceGroup) {
    case "MANUAL_QUOTE":
      return "Base direta de custo informada por fornecedor.";
    case "RETAIL_INTERNET":
      return "Sinal de custo de reposição no varejo e marketplace.";
    case "COMPRASGOV":
      return "Pesquisa de preços praticados no Compras.gov.";
    case "PNCP_PUBLIC":
      return "Histórico público recente do PNCP.";
    case "INTERNAL_HISTORY":
      return "Memória interna de precificação do próprio usuário.";
  }
}

function resolveGroupLimitations(sourceGroup: PriceSourceGroup) {
  switch (sourceGroup) {
    case "MANUAL_QUOTE":
      return "Confirme impostos, frete e prazo da cotação antes de fechar o preço.";
    case "RETAIL_INTERNET":
      return "Base varejista é apenas sinal de custo e não sustenta decisão forte sozinha.";
    case "COMPRASGOV":
      return "Pesquisa pública indica mercado, mas não substitui custo próprio.";
    case "PNCP_PUBLIC":
      return "Histórico PNCP mostra referência pública, não custo real de aquisição.";
    case "INTERNAL_HISTORY":
      return "Histórico interno precisa ser comparado com escopo atual para evitar distorção.";
  }
}

function buildSuggestionGroupStats(
  sourceGroup: PriceSourceGroup,
  references: ProviderPriceReference[]
): SuggestionGroupStats {
  const prices = references.map((item) => item.priceCents).filter((value) => value > 0);
  const confidence =
    references.length === 0
      ? 0.2
      : Math.min(
          0.98,
          references.reduce((sum, item) => sum + item.confidence, 0) / references.length
        );

  const averagePriceCents = average(prices);
  const medianPriceCents = median(prices);

  return {
    sourceGroup,
    lowestPriceCents: prices.length > 0 ? Math.min(...prices) : null,
    highestPriceCents: prices.length > 0 ? Math.max(...prices) : null,
    averagePriceCents,
    medianPriceCents,
    recommendedPriceCents: medianPriceCents ?? averagePriceCents,
    confidence,
    purpose: resolveGroupPurpose(sourceGroup),
    limitations: resolveGroupLimitations(sourceGroup),
    referencesCount: references.length
  };
}

function serializeJobSummary(job: {
  id: string;
  analysisId: string;
  editalItemId: string | null;
  status: PricingJobStatus;
  attemptCount: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  startedAt: Date | null;
  finishedAt: Date | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}): PricingJobSummary {
  return {
    id: job.id,
    analysisId: job.analysisId,
    editalItemId: job.editalItemId,
    status: job.status,
    attemptCount: job.attemptCount,
    maxAttempts: job.maxAttempts,
    nextAttemptAt: job.nextAttemptAt?.toISOString() ?? null,
    startedAt: job.startedAt?.toISOString() ?? null,
    finishedAt: job.finishedAt?.toISOString() ?? null,
    lastError: job.lastError,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString()
  };
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>
) {
  const results: R[] = [];
  let currentIndex = 0;

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (currentIndex < items.length) {
        const index = currentIndex;
        currentIndex += 1;
        results[index] = await mapper(items[index]!);
      }
    })
  );

  return results;
}

async function fetchPncpItemsForAnalysis(analysis: AnalysisIngestionSnapshot) {
  const controlNumber = extractPncpControlFromAnalysis(analysis);
  if (!controlNumber) {
    return [] as PncpApiItem[];
  }

  const parsed = parsePncpControlNumber(controlNumber);
  if (!parsed) {
    return [];
  }

  const url = `https://pncp.gov.br/api/pncp/v1/orgaos/${parsed.cnpj}/compras/${parsed.anoCompra}/${parsed.sequencialCompra}/itens`;

  try {
    const { fetchJson } = await import("@/server/infra/providers/shared/http-client");
    return await fetchJson<PncpApiItem[]>(url, {
      provider: "pncp-pricing-items",
      timeoutMs: 20_000
    });
  } catch (error) {
    pricingLogger.warn("Failed to fetch PNCP items for pricing ingestion.", {
      analysisId: analysis.id,
      controlNumber,
      error
    });
    return [];
  }
}

async function ingestEditalItemsForAnalysis(input: {
  userId: string;
  analysisId: string;
}) {
  const analysis = await prisma.analysis.findFirst({
    where: {
      id: input.analysisId,
      userId: input.userId
    },
    select: {
      id: true,
      userId: true,
      caseName: true,
      agency: true,
      sessionDate: true,
      sourceReferences: true,
      opportunityAssessment: {
        select: {
          procurementObject: true,
          itemsSnapshot: true,
          estimatedTotalValueCents: true
        }
      }
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Oportunidade não encontrada para precificação.",
      code: "PRICING_ANALYSIS_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const pncpItems = await fetchPncpItemsForAnalysis(analysis);
  const fallbackItems =
    Array.isArray(analysis.opportunityAssessment?.itemsSnapshot) &&
    analysis.opportunityAssessment.itemsSnapshot.length > 0
      ? (analysis.opportunityAssessment.itemsSnapshot as Array<Record<string, unknown>>)
      : [];

  const sourceItems =
    pncpItems.length > 0
      ? pncpItems.map((item) => ({
          itemNumber: item.numeroItem != null ? String(item.numeroItem) : null,
          description: compactSpaces(
            [item.descricao, item.informacaoComplementar].filter(Boolean).join(" ")
          ),
          unit: item.unidadeMedida ?? null,
          quantity: parseQuantity(item.quantidade),
          referenceUnitPriceCents: parseMoneyToCents(item.valorUnitarioEstimado),
          referenceTotalPriceCents: parseMoneyToCents(item.valorTotal),
          catmat:
            typeof item.codigoCatmat === "string" || typeof item.codigoCatmat === "number"
              ? String(item.codigoCatmat)
              : typeof item.codigoItemCatalogo === "string" || typeof item.codigoItemCatalogo === "number"
                ? String(item.codigoItemCatalogo)
                : null,
          catser:
            typeof item.codigoCatser === "string" || typeof item.codigoCatser === "number"
              ? String(item.codigoCatser)
              : null,
          rawPayload: item
        }))
      : fallbackItems.map((item, index) => ({
          itemNumber:
            typeof item.itemCode === "string"
              ? item.itemCode
              : typeof item.itemLabel === "string"
                ? item.itemLabel
                : String(index + 1),
          description:
            typeof item.itemDescription === "string"
              ? compactSpaces(item.itemDescription)
              : typeof item.itemLabel === "string"
                ? compactSpaces(item.itemLabel)
                : `Item ${index + 1}`,
          unit: typeof item.unit === "string" ? item.unit : null,
          quantity: typeof item.quantity === "number" ? item.quantity : null,
          referenceUnitPriceCents: null,
          referenceTotalPriceCents: null,
          catmat: null,
          catser: null,
          rawPayload: item
        }));

  if (sourceItems.length === 0) {
    return [] as EditalItem[];
  }

  const persistedItems: EditalItem[] = [];

  for (const sourceItem of sourceItems) {
    if (!sourceItem.description) {
      continue;
    }

    const normalized = buildNormalizedItemInput({
      title: sourceItem.description,
      catmat: sourceItem.catmat,
      catser: sourceItem.catser,
      unit: sourceItem.unit,
      quantity: sourceItem.quantity
    });

    const existing = await prisma.editalItem.findFirst({
      where: {
        analysisId: analysis.id,
        OR: [
          {
            pncpItemId: sourceItem.itemNumber ?? undefined
          },
          {
            itemNumber: sourceItem.itemNumber ?? undefined,
            normalizedDescription: normalized.normalizedDescription
          }
        ]
      }
    });

    const payload = {
      userId: analysis.userId,
      analysisId: analysis.id,
      pncpCompraId: extractPncpControlFromAnalysis(analysis),
      pncpItemId: sourceItem.itemNumber,
      itemNumber: sourceItem.itemNumber,
      description: sourceItem.description,
      normalizedDescription: normalized.normalizedDescription,
      normalizedAttributes: toPrismaJsonValue(normalized.attributes),
      catmat: sourceItem.catmat,
      catser: sourceItem.catser,
      unit: normalized.unit,
      quantity: sourceItem.quantity,
      referenceUnitPriceCents: sourceItem.referenceUnitPriceCents,
      referenceTotalPriceCents:
        sourceItem.referenceTotalPriceCents ??
        (sourceItem.referenceUnitPriceCents != null && sourceItem.quantity != null
          ? Math.round(sourceItem.referenceUnitPriceCents * sourceItem.quantity)
          : analysis.opportunityAssessment?.estimatedTotalValueCents ?? null),
      organ: analysis.agency,
      uf: null,
      modality: null,
      disputeDate: analysis.sessionDate,
      proposalDeadline: analysis.sessionDate,
      rawPayload: toPrismaJsonValue(sourceItem.rawPayload)
    } satisfies Prisma.EditalItemUncheckedCreateInput;

    const item = existing
      ? await prisma.editalItem.update({
          where: {
            id: existing.id
          },
          data: payload
        })
      : await prisma.editalItem.create({
          data: payload
        });

    persistedItems.push(item);
  }

  return persistedItems;
}

function chooseCostBasisGroup(groups: SuggestionGroupStats[]) {
  return (
    groups.find((group) => group.sourceGroup === "MANUAL_QUOTE" && group.recommendedPriceCents != null) ??
    groups.find((group) => group.sourceGroup === "RETAIL_INTERNET" && group.recommendedPriceCents != null) ??
    groups.find((group) => group.sourceGroup === "INTERNAL_HISTORY" && group.recommendedPriceCents != null) ??
    null
  );
}

async function rebuildPricingForItem(input: {
  userId: string;
  analysisId: string;
  item: EditalItem;
  costProfile: {
    defaultFreightCents: number;
    defaultTaxPercent: number;
    defaultOperationalPercent: number;
    minimumMarginPercent: number;
    targetMarginPercent: number;
  };
}) {
  await prisma.productMatch.deleteMany({
    where: {
      editalItemId: input.item.id
    }
  });
  await prisma.priceReference.deleteMany({
    where: {
      editalItemId: input.item.id
    }
  });
  await prisma.bidPricingScenario.deleteMany({
    where: {
      editalItemId: input.item.id
    }
  });
  await prisma.priceSuggestionGroup.deleteMany({
    where: {
      editalItemId: input.item.id
    }
  });

  const normalized = buildNormalizedItemInput({
    title: input.item.description,
    catmat: input.item.catmat,
    catser: input.item.catser,
    unit: input.item.unit,
    quantity: input.item.quantity
  });
  const providerInput: PricingProviderSearchInput = {
    userId: input.userId,
    analysisId: input.analysisId,
    editalItemId: input.item.id,
    pncpCompraId: input.item.pncpCompraId,
    pncpItemId: input.item.pncpItemId,
    query: input.item.description,
    normalizedDescription: normalized.normalizedDescription,
    catmat: input.item.catmat,
    catser: input.item.catser,
    unit: input.item.unit,
    quantity: input.item.quantity,
    extractedAttributes: normalized.attributes,
    bannedTerms: normalized.bannedTerms,
    requiredTerms: normalized.requiredTerms
  };

  const providerResults = (
    await Promise.allSettled(
      providerInstances.map((provider) => safeProviderSearch(provider, providerInput))
    )
  ).flatMap((result) => (result.status === "fulfilled" ? result.value : []));

  const persistedReferences = [];

  for (const reference of providerResults) {
    const match = evaluatePriceMatch({
      item: providerInput,
      reference
    });

    const createdReference = await prisma.priceReference.create({
      data: {
        userId: input.userId,
        analysisId: input.analysisId,
        editalItemId: input.item.id,
        sourceGroup: reference.sourceGroup,
        sourceType: reference.sourceType,
        title: reference.title,
        normalizedTitle: reference.normalizedTitle,
        priceCents: reference.priceCents,
        seller: reference.seller,
        url: reference.url,
        confidence: reference.confidence,
        capturedAt: reference.capturedAt,
        metadata: toPrismaJsonValue(reference.metadata ?? {}),
        rawPayload: toPrismaJsonValue(reference.rawPayload ?? {})
      }
    });

    await prisma.productMatch.create({
      data: {
        userId: input.userId,
        analysisId: input.analysisId,
        editalItemId: input.item.id,
        priceReferenceId: createdReference.id,
        score: match.score,
        accepted: match.accepted,
        reasons: toPrismaJsonValue(match.reasons)
      }
    });

    if (match.accepted) {
      persistedReferences.push({
        ...reference,
        id: createdReference.id
      });
    }
  }

  const groupedReferences = new Map<PriceSourceGroup, ProviderPriceReference[]>();

  for (const reference of persistedReferences) {
    const bucket = groupedReferences.get(reference.sourceGroup) ?? [];
    bucket.push(reference);
    groupedReferences.set(reference.sourceGroup, bucket);
  }

  const groupStats = [...groupedReferences.entries()].map(([sourceGroup, references]) =>
    buildSuggestionGroupStats(sourceGroup, references)
  );

  for (const group of groupStats) {
    await prisma.priceSuggestionGroup.create({
      data: {
        userId: input.userId,
        analysisId: input.analysisId,
        editalItemId: input.item.id,
        sourceGroup: group.sourceGroup,
        lowestPriceCents: group.lowestPriceCents,
        highestPriceCents: group.highestPriceCents,
        averagePriceCents: group.averagePriceCents,
        medianPriceCents: group.medianPriceCents,
        recommendedPriceCents: group.recommendedPriceCents,
        confidence: group.confidence,
        purpose: group.purpose,
        limitations: group.limitations,
        referencesCount: group.referencesCount,
        metadata: toPrismaJsonValue({})
      }
    });
  }

  const costBasisGroup = chooseCostBasisGroup(groupStats);

  for (const group of groupStats) {
    const scenario = calculatePricingScenario({
      sourceGroup: group.sourceGroup,
      selectedGroup: group,
      costBasisGroup,
      fallbackReferencePriceCents: input.item.referenceUnitPriceCents,
      freightCents: input.costProfile.defaultFreightCents,
      taxPercent: input.costProfile.defaultTaxPercent,
      operationalPercent: input.costProfile.defaultOperationalPercent,
      minimumMarginPercent: input.costProfile.minimumMarginPercent,
      targetMarginPercent: input.costProfile.targetMarginPercent
    });

    await prisma.bidPricingScenario.create({
      data: {
        userId: input.userId,
        analysisId: input.analysisId,
        editalItemId: input.item.id,
        sourceGroup: scenario.sourceGroup,
        decisionStatus: scenario.decisionStatus,
        confidence: scenario.confidence,
        costBasisCents: scenario.costBasisCents,
        referencePriceCents: scenario.referencePriceCents,
        totalCostCents: scenario.totalCostCents,
        minimumViablePriceCents: scenario.minimumViablePriceCents,
        targetPriceCents: scenario.targetPriceCents,
        competitivePriceCents: scenario.competitivePriceCents,
        chosenPriceCents: scenario.chosenPriceCents,
        estimatedMarginPercent: scenario.estimatedMarginPercent,
        summary: scenario.summary,
        limitations: scenario.limitations,
        metadata: toPrismaJsonValue(scenario.metadata)
      }
    });
  }
}

function computeRetryDelayMs(attemptCount: number) {
  const exponent = Math.min(Math.max(attemptCount - 1, 0), 5);
  return PRICING_RETRY_BASE_DELAY_MS * 2 ** exponent;
}

async function claimPricingJob(): Promise<ClaimedPricingJob | null> {
  const now = new Date();
  const candidates = await prisma.pricingJob.findMany({
    where: {
      status: {
        in: ["QUEUED", "RETRY"]
      },
      nextAttemptAt: {
        lte: now
      }
    },
    orderBy: [{ nextAttemptAt: "asc" }, { createdAt: "asc" }],
    take: Math.max(PRICING_WORKER_BATCH_SIZE * 3, 6),
    select: {
      id: true,
      userId: true,
      analysisId: true,
      editalItemId: true,
      status: true,
      attemptCount: true,
      maxAttempts: true
    }
  });

  for (const candidate of candidates) {
    if (candidate.status !== "QUEUED" && candidate.status !== "RETRY") {
      continue;
    }

    const claimed = await prisma.pricingJob.updateMany({
      where: {
        id: candidate.id,
        status: candidate.status,
        attemptCount: candidate.attemptCount
      },
      data: {
        status: "PROCESSING",
        attemptCount: {
          increment: 1
        },
        startedAt: now,
        finishedAt: null,
        lastError: null
      }
    });

    if (claimed.count === 1) {
      return {
        id: candidate.id,
        userId: candidate.userId,
        analysisId: candidate.analysisId,
        editalItemId: candidate.editalItemId,
        status: candidate.status,
        attemptCount: candidate.attemptCount + 1,
        maxAttempts: candidate.maxAttempts
      };
    }
  }

  return null;
}

async function processClaimedPricingJob(job: ClaimedPricingJob) {
  const costProfile =
    (await prisma.userCostProfile.findUnique({
      where: {
        userId: job.userId
      }
    })) ??
    (await prisma.userCostProfile.create({
      data: {
        userId: job.userId
      }
    }));

  try {
    const items = await ingestEditalItemsForAnalysis({
      userId: job.userId,
      analysisId: job.analysisId
    });
    const targetItems =
      job.editalItemId != null
        ? items.filter((item) => item.id === job.editalItemId)
        : items;

    await mapWithConcurrency(targetItems, PRICING_ITEM_CONCURRENCY, async (item) =>
      rebuildPricingForItem({
        userId: job.userId,
        analysisId: job.analysisId,
        item,
        costProfile
      })
    );

    await prisma.pricingJob.update({
      where: {
        id: job.id
      },
      data: {
        status: "COMPLETED",
        finishedAt: new Date(),
        lastError: null
      }
    });

    await createUserNotification({
      userId: job.userId,
      type: "SYSTEM",
      title: "Inteligência de preços atualizada",
      message:
        targetItems.length > 0
          ? `A leitura multi-fonte de preços terminou para ${targetItems.length} item(ns).`
          : "A leitura multi-fonte terminou, mas não encontrou itens estruturados para precificar.",
      linkUrl: `/ferramentas/precificacao?analysisId=${job.analysisId}`
    });

    return {
      outcome: "completed" as const
    };
  } catch (error) {
    const shouldRetry = job.attemptCount < job.maxAttempts;
    const errorMessage = error instanceof Error ? error.message : "Falha na engine de pricing.";

    await prisma.pricingJob.update({
      where: {
        id: job.id
      },
      data: {
        status: shouldRetry ? "RETRY" : "FAILED",
        nextAttemptAt: shouldRetry ? new Date(Date.now() + computeRetryDelayMs(job.attemptCount)) : new Date(),
        finishedAt: shouldRetry ? null : new Date(),
        startedAt: shouldRetry ? null : new Date(),
        lastError: errorMessage
      }
    });

    pricingLogger.warn("Pricing job failed.", {
      jobId: job.id,
      analysisId: job.analysisId,
      attempt: job.attemptCount,
      maxAttempts: job.maxAttempts,
      shouldRetry,
      error
    });

    return {
      outcome: shouldRetry ? ("retry" as const) : ("failed" as const)
    };
  }
}

export async function createPricingJob(input: {
  userId: string;
  analysisId: string;
  editalItemId?: string | null;
  force?: boolean;
}) {
  const analysis = await prisma.analysis.findFirst({
    where: {
      id: input.analysisId,
      userId: input.userId
    },
    select: {
      id: true
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Oportunidade não encontrada para iniciar a inteligência de preços.",
      code: "PRICING_ANALYSIS_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  if (!input.force) {
    const existing = await prisma.pricingJob.findFirst({
      where: {
        userId: input.userId,
        analysisId: input.analysisId,
        editalItemId: input.editalItemId ?? null,
        status: {
          in: ["QUEUED", "PROCESSING", "RETRY"]
        }
      },
      orderBy: {
        createdAt: "desc"
      }
    });

    if (existing) {
      return serializeJobSummary(existing);
    }
  }

  const job = await prisma.pricingJob.create({
    data: {
      userId: input.userId,
      analysisId: input.analysisId,
      editalItemId: input.editalItemId ?? null,
      status: "QUEUED",
      maxAttempts: PRICING_JOB_MAX_ATTEMPTS
    }
  });

  return serializeJobSummary(job);
}

export async function getLatestPricingJobForAnalysis(input: {
  userId: string;
  analysisId: string;
}) {
  const job = await prisma.pricingJob.findFirst({
    where: {
      userId: input.userId,
      analysisId: input.analysisId
    },
    orderBy: {
      createdAt: "desc"
    }
  });

  return job ? serializeJobSummary(job) : null;
}

export async function getPricingJobStatus(input: {
  userId: string;
  jobId: string;
}) {
  const job = await prisma.pricingJob.findFirst({
    where: {
      id: input.jobId,
      userId: input.userId
    },
    include: {
      analysis: {
        select: {
          id: true,
          caseName: true,
          agency: true,
          editalNumber: true
        }
      }
    }
  });

  if (!job) {
    throw new AppError({
      message: "Job de pricing não encontrado.",
      code: "PRICING_JOB_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const items = await prisma.editalItem.findMany({
    where: {
      userId: input.userId,
      analysisId: job.analysisId,
      ...(job.editalItemId ? { id: job.editalItemId } : {})
    },
    include: {
      priceSuggestionGroups: {
        orderBy: {
          sourceGroup: "asc"
        }
      },
      pricingScenarios: {
        orderBy: {
          sourceGroup: "asc"
        }
      }
    },
    orderBy: [{ itemNumber: "asc" }, { createdAt: "asc" }]
  });

  return {
    job: serializeJobSummary(job),
    analysis: job.analysis,
    items: items.map(toEditalItemPricingView)
  };
}

export async function getPricingScenarioForItem(input: {
  userId: string;
  itemId: string;
}) {
  const item = await prisma.editalItem.findFirst({
    where: {
      id: input.itemId,
      userId: input.userId
    },
    include: {
      priceSuggestionGroups: {
        orderBy: {
          sourceGroup: "asc"
        }
      },
      pricingScenarios: {
        orderBy: {
          sourceGroup: "asc"
        }
      }
    }
  });

  if (!item) {
    throw new AppError({
      message: "Item de edital não encontrado para pricing.",
      code: "PRICING_ITEM_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return toEditalItemPricingView(item);
}

export async function listPriceReferencesForItem(input: {
  userId: string;
  itemId: string;
}) {
  const references = await prisma.priceReference.findMany({
    where: {
      userId: input.userId,
      editalItemId: input.itemId
    },
    include: {
      productMatches: true
    },
    orderBy: [{ sourceGroup: "asc" }, { capturedAt: "desc" }]
  });

  return references.map((reference) => {
    const bestMatch = [...reference.productMatches].sort((left, right) => right.score - left.score)[0];
    return {
      id: reference.id,
      sourceGroup: reference.sourceGroup,
      sourceType: reference.sourceType,
      title: reference.title,
      priceCents: reference.priceCents,
      seller: reference.seller,
      url: reference.url,
      confidence: reference.confidence,
      capturedAt: reference.capturedAt.toISOString(),
      accepted: bestMatch?.accepted ?? true,
      score: bestMatch?.score ?? null,
      reasons: Array.isArray(bestMatch?.reasons) ? (bestMatch?.reasons as string[]) : []
    } satisfies PriceReferenceView;
  });
}

export async function upsertUserCostProfile(input: {
  userId: string;
  defaultFreightCents?: number;
  defaultTaxPercent?: number;
  defaultOperationalPercent?: number;
  minimumMarginPercent?: number;
  targetMarginPercent?: number;
  preferredSourceGroup?: PriceSourceGroup | null;
}) {
  return prisma.userCostProfile.upsert({
    where: {
      userId: input.userId
    },
    update: {
      defaultFreightCents: input.defaultFreightCents ?? undefined,
      defaultTaxPercent: input.defaultTaxPercent ?? undefined,
      defaultOperationalPercent: input.defaultOperationalPercent ?? undefined,
      minimumMarginPercent: input.minimumMarginPercent ?? undefined,
      targetMarginPercent: input.targetMarginPercent ?? undefined,
      preferredSourceGroup: input.preferredSourceGroup ?? undefined
    },
    create: {
      userId: input.userId,
      defaultFreightCents: input.defaultFreightCents ?? 0,
      defaultTaxPercent: input.defaultTaxPercent ?? 0,
      defaultOperationalPercent: input.defaultOperationalPercent ?? 0,
      minimumMarginPercent: input.minimumMarginPercent ?? 8,
      targetMarginPercent: input.targetMarginPercent ?? 18,
      preferredSourceGroup: input.preferredSourceGroup ?? null
    }
  });
}

export async function createSupplierQuoteAndQueuePricing(input: {
  userId: string;
  editalItemId: string;
  supplierName: string;
  quoteTitle?: string | null;
  quotedUnitPriceCents: number;
  quantity?: number | null;
  url?: string | null;
  notes?: string | null;
  validUntil?: Date | null;
}) {
  const item = await prisma.editalItem.findFirst({
    where: {
      id: input.editalItemId,
      userId: input.userId
    }
  });

  if (!item) {
    throw new AppError({
      message: "Item de edital não encontrado para anexar a cotação.",
      code: "SUPPLIER_QUOTE_ITEM_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const quote = await prisma.supplierQuote.create({
    data: {
      userId: input.userId,
      analysisId: item.analysisId,
      editalItemId: item.id,
      supplierName: input.supplierName,
      quoteTitle: input.quoteTitle ?? null,
      quotedUnitPriceCents: input.quotedUnitPriceCents,
      quantity: input.quantity ?? null,
      url: input.url ?? null,
      notes: input.notes ?? null,
      validUntil: input.validUntil ?? null
    }
  });

  const job = await createPricingJob({
    userId: input.userId,
    analysisId: item.analysisId,
    editalItemId: item.id,
    force: true
  });

  return {
    quoteId: quote.id,
    job
  };
}

export async function processPricingJobQueue(input?: {
  maxJobs?: number;
}) {
  const maxJobs = Math.min(
    Math.max(Math.trunc(Number(input?.maxJobs ?? PRICING_WORKER_BATCH_SIZE)), 1),
    PRICING_WORKER_BATCH_SIZE
  );
  const claimedJobs: ClaimedPricingJob[] = [];

  while (claimedJobs.length < maxJobs) {
    const job = await claimPricingJob();
    if (!job) {
      break;
    }

    claimedJobs.push(job);
  }

  if (claimedJobs.length === 0) {
    return {
      scanned: 0,
      claimed: 0,
      completed: 0,
      retried: 0,
      failed: 0
    };
  }

  const results = await mapWithConcurrency(claimedJobs, Math.min(2, claimedJobs.length), (job) =>
    processClaimedPricingJob(job)
  );

  return {
    scanned: claimedJobs.length,
    claimed: claimedJobs.length,
    completed: results.filter((item) => item.outcome === "completed").length,
    retried: results.filter((item) => item.outcome === "retry").length,
    failed: results.filter((item) => item.outcome === "failed").length
  };
}

function toSuggestionGroupView(group: {
  id: string;
  sourceGroup: PriceSourceGroup;
  lowestPriceCents: number | null;
  highestPriceCents: number | null;
  averagePriceCents: number | null;
  medianPriceCents: number | null;
  recommendedPriceCents: number | null;
  confidence: number;
  purpose: string | null;
  limitations: string | null;
  referencesCount: number;
}): PriceSuggestionGroupView {
  return {
    id: group.id,
    sourceGroup: group.sourceGroup,
    lowestPriceCents: group.lowestPriceCents,
    highestPriceCents: group.highestPriceCents,
    averagePriceCents: group.averagePriceCents,
    medianPriceCents: group.medianPriceCents,
    recommendedPriceCents: group.recommendedPriceCents,
    confidence: group.confidence,
    purpose: group.purpose,
    limitations: group.limitations,
    referencesCount: group.referencesCount
  };
}

function toScenarioView(scenario: {
  id: string;
  sourceGroup: PriceSourceGroup;
  decisionStatus: BidPricingScenarioView["decisionStatus"];
  confidence: number;
  costBasisCents: number | null;
  referencePriceCents: number | null;
  totalCostCents: number | null;
  minimumViablePriceCents: number | null;
  targetPriceCents: number | null;
  competitivePriceCents: number | null;
  chosenPriceCents: number | null;
  estimatedMarginPercent: number | null;
  summary: string | null;
  limitations: string | null;
}): BidPricingScenarioView {
  return {
    id: scenario.id,
    sourceGroup: scenario.sourceGroup,
    decisionStatus: scenario.decisionStatus,
    confidence: scenario.confidence,
    costBasisCents: scenario.costBasisCents,
    referencePriceCents: scenario.referencePriceCents,
    totalCostCents: scenario.totalCostCents,
    minimumViablePriceCents: scenario.minimumViablePriceCents,
    targetPriceCents: scenario.targetPriceCents,
    competitivePriceCents: scenario.competitivePriceCents,
    chosenPriceCents: scenario.chosenPriceCents,
    estimatedMarginPercent: scenario.estimatedMarginPercent,
    summary: scenario.summary,
    limitations: scenario.limitations
  };
}

function toEditalItemPricingView(item: EditalItem & {
  priceSuggestionGroups: Array<{
    id: string;
    sourceGroup: PriceSourceGroup;
    lowestPriceCents: number | null;
    highestPriceCents: number | null;
    averagePriceCents: number | null;
    medianPriceCents: number | null;
    recommendedPriceCents: number | null;
    confidence: number;
    purpose: string | null;
    limitations: string | null;
    referencesCount: number;
  }>;
  pricingScenarios: Array<{
    id: string;
    sourceGroup: PriceSourceGroup;
    decisionStatus: BidPricingScenarioView["decisionStatus"];
    confidence: number;
    costBasisCents: number | null;
    referencePriceCents: number | null;
    totalCostCents: number | null;
    minimumViablePriceCents: number | null;
    targetPriceCents: number | null;
    competitivePriceCents: number | null;
    chosenPriceCents: number | null;
    estimatedMarginPercent: number | null;
    summary: string | null;
    limitations: string | null;
  }>;
}): EditalItemPricingView {
  return {
    id: item.id,
    itemNumber: item.itemNumber,
    description: item.description,
    normalizedDescription: item.normalizedDescription,
    unit: item.unit,
    quantity: item.quantity,
    referenceUnitPriceCents: item.referenceUnitPriceCents,
    referenceTotalPriceCents: item.referenceTotalPriceCents,
    suggestionGroups: item.priceSuggestionGroups.map(toSuggestionGroupView),
    scenarios: item.pricingScenarios.map(toScenarioView)
  };
}
