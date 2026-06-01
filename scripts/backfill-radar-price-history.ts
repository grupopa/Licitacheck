import "dotenv/config";

import { PrismaClient } from "@prisma/client";

import { parseNumeroControlePncp } from "@/server/services/radar/radar-utils";
import { fetchPncpPurchaseItems } from "@/server/services/radar/radar-detail-service";
import {
  normalizePncpItemToRadarItem,
  upsertPncpRadarOpportunityItems,
} from "@/server/services/radar/opportunity-item-normalization";
import {
  extractSearchTermsFromOpportunity,
  searchHistoricalPrices,
} from "@/server/services/radar/price-intelligence-service";

const prisma = new PrismaClient();

const LIMIT = Number(process.env.RADAR_PRICE_BACKFILL_LIMIT ?? "200");
const CONCURRENCY = Math.max(1, Number(process.env.RADAR_PRICE_BACKFILL_CONCURRENCY ?? "3"));
const DAYS_BACK = Number(process.env.RADAR_PRICE_BACKFILL_DAYS_BACK ?? "120");

type BackfillStats = {
  processed: number;
  success: number;
  failed: number;
  skipped: number;
  itemsFetched: number;
  itemsUpserted: number;
  historicalFound: number;
  historicalUsed: number;
};

const stats: BackfillStats = {
  processed: 0,
  success: 0,
  failed: 0,
  skipped: 0,
  itemsFetched: 0,
  itemsUpserted: 0,
  historicalFound: 0,
  historicalUsed: 0,
};

function chunkArray<T>(arr: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

async function processOpportunity(control: string) {
  const parsed = parseNumeroControlePncp(control);
  if (!parsed) {
    stats.skipped += 1;
    return;
  }

  const pncpItems = await fetchPncpPurchaseItems(parsed);
  stats.itemsFetched += pncpItems.length;

  if (pncpItems.length > 0) {
    const normalized = pncpItems
      .map((item, index) => normalizePncpItemToRadarItem(item, control, index))
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (normalized.length > 0) {
      const upsertResult = await upsertPncpRadarOpportunityItems(normalized);
      stats.itemsUpserted += upsertResult.created + upsertResult.updated;
    }
  }

  const [opportunity, dbItems] = await Promise.all([
    prisma.radarOpportunityIndex.findUnique({
      where: { numeroControlePncp: control },
      select: {
        objetoCompra: true,
        modalidadeNome: true,
        agency: true,
        city: true,
        uf: true,
        cnpj: true,
        codigoUnidadeAdministrativa: true,
        pncpBuyerUnit: true,
      },
    }),
    prisma.radarOpportunityItem.findMany({
      where: { opportunityId: control, source: { in: ["PORTAL", "PNCP"] } },
      select: {
        description: true,
        quantity: true,
        rawMetadata: true,
        catmatCode: true,
        catserCode: true,
      },
    }),
  ]);

  if (!opportunity) {
    stats.skipped += 1;
    return;
  }

  const items = dbItems.map((item) => {
    const rawMeta = (item.rawMetadata ?? {}) as Record<string, unknown>;
    return {
      description: item.description,
      catmatCode:
        (rawMeta.selectedCatmatCode as string | null) ??
        item.catmatCode ??
        (rawMeta.catmatCode as string | null) ??
        null,
      catserCode:
        (rawMeta.selectedCatserCode as string | null) ??
        item.catserCode ??
        (rawMeta.catserCode as string | null) ??
        null,
    };
  });

  const totalQuantity = dbItems.reduce((sum, item) => {
    const qty = typeof item.quantity === "number" && Number.isFinite(item.quantity) ? item.quantity : 1;
    return sum + (qty > 0 ? qty : 1);
  }, 0);

  const terms = extractSearchTermsFromOpportunity({
    objetoCompra: opportunity.objetoCompra,
    modalidadeNome: opportunity.modalidadeNome,
    agencyCnpj: opportunity.cnpj,
    agencyName: opportunity.agency,
    unitCode: opportunity.codigoUnidadeAdministrativa,
    unitName: opportunity.pncpBuyerUnit,
    city: opportunity.city,
    uf: opportunity.uf,
    items,
  });

  const result = await searchHistoricalPrices(terms, totalQuantity > 0 ? totalQuantity : null);

  stats.historicalFound += result.totalRecordsFound;
  stats.historicalUsed += result.totalRecordsUsed;
  stats.success += 1;

  console.log(
    `[OK] ${control} | conf=${result.confidence} | found=${result.totalRecordsFound} | used=${result.totalRecordsUsed} | scope=${result.calculationScopeLabel ?? "-"}`
  );
}

async function main() {
  const fromDate = new Date(Date.now() - DAYS_BACK * 24 * 60 * 60 * 1000);

  const opportunities = await prisma.radarOpportunityIndex.findMany({
    where: {
      source: "PNCP",
      createdAt: { gte: fromDate },
    },
    select: { numeroControlePncp: true },
    orderBy: { createdAt: "desc" },
    take: LIMIT,
  });

  const controls = opportunities.map((o) => o.numeroControlePncp);
  console.log(
    `[START] backfill price history | total=${controls.length} | concurrency=${CONCURRENCY} | daysBack=${DAYS_BACK}`
  );

  for (const batch of chunkArray(controls, CONCURRENCY)) {
    await Promise.allSettled(
      batch.map(async (control) => {
        stats.processed += 1;
        try {
          await processOpportunity(control);
        } catch (error) {
          stats.failed += 1;
          console.error(`[FAIL] ${control}`, error);
        }
      })
    );
  }

  console.log(
    `[DONE] processed=${stats.processed} success=${stats.success} failed=${stats.failed} skipped=${stats.skipped} itemsFetched=${stats.itemsFetched} itemsUpserted=${stats.itemsUpserted} historicalFound=${stats.historicalFound} historicalUsed=${stats.historicalUsed}`
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
