/**
 * Licitar Digital — Scrape active auctions for Radar
 *
 * Finds auctions that are currently accepting proposals
 * and outputs them in a format compatible with the Radar system.
 *
 * Run: npx tsx scripts/scrape-licitar-digital-radar.ts
 */

import "dotenv/config";
import {
  searchAuctions,
  closeBrowser,
} from "../server/integrations/licitar-digital/browser-client";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface RadarItem {
  source: "licitardigital";
  externalId: string;
  numeroControlePncp: string;
  objeto: string;
  modalidade: string;
  orgao: string;
  uf: string;
  dataPublicacao: string | null;
  dataAbertura: string | null;
  dataEncerramento: string | null;
  valorEstimado: number | null;
  urlEdital: string;
  status: string;
  raw: Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mapAuctionType(type: string): string {
  const map: Record<string, string> = {
    R: "Concorrência",
    D: "Dispensa",
    E: "Pregão Eletrônico",
    C: "Credenciamento",
    I: "Inexigibilidade",
    L: "Leilão",
  };
  return map[type] ?? type;
}

function formatDate(dateStr: string | null): string | null {
  if (!dateStr) return null;
  try {
    return dateStr.slice(0, 10);
  } catch {
    return null;
  }
}

function isAcceptingProposals(item: {
  auctionFinished: number;
  auctionCanceled: number;
  startDateTimeDispute: string | null;
  auctionStartDate: string | null;
}): boolean {
  if (item.auctionFinished === 1) return false;
  if (item.auctionCanceled === 1) return false;

  const now = new Date();

  if (item.startDateTimeDispute) {
    const disputeStart = new Date(item.startDateTimeDispute);
    if (disputeStart > new Date(now.getTime() - 24 * 60 * 60 * 1000)) {
      return true;
    }
  }

  if (item.auctionStartDate) {
    const startDate = new Date(item.auctionStartDate);
    if (startDate > new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)) {
      return true;
    }
  }

  return false;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  console.log("=== Licitar Digital Radar Scraper ===\n");

  try {
    console.log("1. Searching for auctions...");
    const allItems: RadarItem[] = [];
    const seenIds = new Set<number>();
    let offset = 0;
    const maxPages = 10;
    let totalInApi = 0;

    for (let page = 0; page < maxPages; page++) {
      console.log(`   Page ${page + 1} (offset: ${offset})...`);
      const result = await searchAuctions({}, offset);
      totalInApi = result.meta.count;

      if (!result.items.length) {
        console.log("   No more items");
        break;
      }

      for (const item of result.items) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);

        if (isAcceptingProposals(item)) {
          allItems.push({
            source: "licitardigital",
            externalId: String(item.id),
            numeroControlePncp: `LD-${item.auctionNumber ?? item.id}`,
            objeto: item.simpleDescription ?? "",
            modalidade: mapAuctionType(item.auctionType),
            orgao: [item.organizationName, item.organizationUnitName]
              .filter(Boolean)
              .join(" - "),
            uf: "",
            dataPublicacao: formatDate(item.dateTimeInsert),
            dataAbertura: formatDate(item.auctionStartDate),
            dataEncerramento: null,
            valorEstimado: null,
            urlEdital: `https://app2.licitardigital.com.br/pesquisa/${item.id}`,
            status: "ABERTA",
            raw: item as unknown as Record<string, unknown>,
          });
        }
      }

      console.log(
        `   Found ${result.items.length} items, ${allItems.length} accepting proposals so far`
      );

      if (offset + 20 >= result.meta.count) break;
      offset += 20;
    }

    console.log("\n=== Results ===");
    console.log(`Total auctions in API: ${totalInApi}`);
    console.log(`Auctions accepting proposals: ${allItems.length}`);

    if (allItems.length > 0) {
      console.log("\nFirst 20 auctions accepting proposals:");
      for (const item of allItems.slice(0, 20)) {
        console.log(`\n--- ${item.numeroControlePncp} ---`);
        console.log(`  Modalidade: ${item.modalidade}`);
        console.log(`  Órgão: ${item.orgao}`);
        console.log(`  Abertura: ${item.dataAbertura ?? "N/A"}`);
        console.log(`  Objeto: ${item.objeto.slice(0, 120)}...`);
      }
    }

    const outputPath = "/tmp/licitar-digital-radar.json";
    const fs = await import("fs");
    fs.writeFileSync(outputPath, JSON.stringify(allItems, null, 2));
    console.log(`\nResults saved to: ${outputPath}`);
  } catch (error) {
    console.error("Error:", error);
  } finally {
    await closeBrowser();
  }
}

main().catch(console.error);
