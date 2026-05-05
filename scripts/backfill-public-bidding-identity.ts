import { PrismaClient } from "@prisma/client";

import {
  resolvePublicBiddingIdentity,
  resolvePublicBiddingIdentityFromAnalysis
} from "@/src/lib/bidding/resolve-public-bidding-identity";

const prisma = new PrismaClient();
const batchSize = Number(process.env.PUBLIC_BIDDING_BACKFILL_BATCH_SIZE ?? "100");

function isSuspiciousLabel(value: string | null | undefined) {
  const normalized = (value ?? "").trim();
  if (!normalized) return true;
  if (/^\d{1,6}$/.test(normalized)) return true;
  if (/^(?:edital\s*)?\d{1,6}$/i.test(normalized)) return true;
  if (/^(?:6|68|1|90001)$/i.test(normalized)) return true;
  if (/mod\.\s*\d+/i.test(normalized)) return true;
  return false;
}

async function fetchPncpPageTitle(url: string | null) {
  if (!url) return null;

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000)
    });

    if (!response.ok) return null;

    const html = await response.text();
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
    const visibleTitle = (h1 ?? title ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    return {
      visibleTitle: /portal nacional de contrata/i.test(visibleTitle) ? null : visibleTitle,
      html
    };
  } catch {
    return null;
  }
}

async function backfillRadar() {
  let cursor: string | undefined;

  for (;;) {
    const rows = await prisma.radarOpportunityIndex.findMany({
      where: {
        OR: [
          { publicBiddingLabel: null },
          { publicBiddingIdentityConfidence: "low" },
          { publicBiddingLabel: { in: ["68", "6", "1", "90001"] } }
        ]
      },
      orderBy: { id: "asc" },
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0,
      take: batchSize
    });

    if (rows.length === 0) break;

    for (const row of rows) {
      if (row.publicBiddingLabel && !isSuspiciousLabel(row.publicBiddingLabel)) {
        continue;
      }

      const page = await fetchPncpPageTitle(row.sourceUrl);
      const identity = resolvePublicBiddingIdentity({
        pncpApiData: row as unknown as Record<string, unknown>,
        pncpVisibleTitle: page?.visibleTitle ?? row.pncpVisibleTitle,
        pncpHtml: page?.html,
        objectText: row.objetoCompra,
        modalidadeNome: row.modalidadeNome,
        modalidadeId: row.modalidadeId,
        numeroCompra: row.procurementNumber,
        anoCompra: row.anoCompra,
        sequencialCompra: row.sequencialCompra,
        numeroControlePncp: row.numeroControlePncp,
        sourceReferences: row.portalRawMetadata
      });

      if (!identity.publicLabel || identity.confidence === "low") {
        continue;
      }

      await prisma.radarOpportunityIndex.update({
        where: { id: row.id },
        data: {
          publicBiddingLabel: identity.publicLabel,
          publicBiddingNumber: identity.publicNumber,
          publicBiddingYear: identity.publicYear,
          publicBiddingModality: identity.modality,
          publicBiddingIdentitySource: identity.source,
          publicBiddingIdentityConfidence: identity.confidence,
          pncpControlNumber: identity.pncpControlNumber ?? row.numeroControlePncp,
          pncpVisibleTitle: page?.visibleTitle ?? row.pncpVisibleTitle
        }
      });

      console.log(
        `[FIXED] opportunityId=${row.id} old="${row.publicBiddingLabel ?? row.procurementNumber ?? ""}" new="${identity.publicLabel}" source="${identity.source}" confidence="${identity.confidence}"`
      );
    }

    cursor = rows.at(-1)?.id;
  }
}

async function backfillAnalyses() {
  let cursor: string | undefined;

  for (;;) {
    const rows = await prisma.analysis.findMany({
      where: {
        OR: [
          { publicBiddingLabel: null },
          { publicBiddingIdentityConfidence: "low" },
          { editalNumber: { in: ["68", "6", "1", "90001"] } }
        ]
      },
      orderBy: { id: "asc" },
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0,
      take: batchSize
    });

    if (rows.length === 0) break;

    for (const row of rows) {
      if (row.publicBiddingLabel && !isSuspiciousLabel(row.publicBiddingLabel)) {
        continue;
      }

      const identity = resolvePublicBiddingIdentityFromAnalysis(row);
      if (!identity.publicLabel || identity.confidence === "low") {
        continue;
      }

      await prisma.analysis.update({
        where: { id: row.id },
        data: {
          editalNumber: identity.publicLabel,
          publicBiddingLabel: identity.publicLabel,
          publicBiddingNumber: identity.publicNumber,
          publicBiddingYear: identity.publicYear,
          publicBiddingModality: identity.modality,
          publicBiddingIdentitySource: identity.source,
          publicBiddingIdentityConfidence: identity.confidence,
          pncpControlNumber: identity.pncpControlNumber
        }
      });

      console.log(
        `[FIXED] analysisId=${row.id} old="${row.editalNumber}" new="${identity.publicLabel}" source="${identity.source}" confidence="${identity.confidence}"`
      );
    }

    cursor = rows.at(-1)?.id;
  }
}

async function main() {
  await backfillRadar();
  await backfillAnalyses();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
