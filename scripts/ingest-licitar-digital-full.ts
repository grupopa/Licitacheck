/**
 * Licitar Digital — Full ingestion script
 *
 * Fetches ALL auctions receiving proposals from all UFs
 * and saves to JSON for radar integration.
 *
 * Run: npx tsx scripts/ingest-licitar-digital-full.ts
 */

import "dotenv/config";
import { licitarDigitalConnector } from "../src/tenders/connectors/licitarDigitalConnector";
import { closeBrowser } from "../server/integrations/licitar-digital/browser-client";

async function main() {
  console.log("=== Licitar Digital Full Ingestion ===\n");
  console.log("Buscando TODAS as licitações recebendo propostas...\n");

  const start = Date.now();

  try {
    const results = await licitarDigitalConnector.search({ keywords: [] });
    const duration = ((Date.now() - start) / 1000).toFixed(0);

    console.log(`\n=== RESULTADO ===`);
    console.log(`Total: ${results.length} licitações recebendo propostas`);
    console.log(`Tempo: ${duration}s`);

    // Stats by UF
    const ufCounts: Record<string, number> = {};
    for (const r of results) {
      ufCounts[r.uf ?? "N/A"] = (ufCounts[r.uf ?? "N/A"] ?? 0) + 1;
    }
    console.log("\nPor UF:");
    Object.entries(ufCounts).sort((a, b) => b[1] - a[1]).forEach(([uf, count]) => {
      console.log(`  ${uf}: ${count}`);
    });

    // Stats by type
    const typeCounts: Record<string, number> = {};
    for (const r of results) {
      typeCounts[r.modalidade ?? "?"] = (typeCounts[r.modalidade ?? "?"] ?? 0) + 1;
    }
    console.log("\nPor modalidade:");
    Object.entries(typeCounts).sort((a, b) => b[1] - a[1]).forEach(([type, count]) => {
      console.log(`  ${type}: ${count}`);
    });

    // Save to JSON
    const fs = await import("fs");
    const outputPath = "/tmp/licitar-digital-full-ingestion.json";
    fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
    console.log(`\nSalvo em: ${outputPath}`);

    // Also save a summary
    const summary = {
      timestamp: new Date().toISOString(),
      total: results.length,
      byUf: ufCounts,
      byType: typeCounts,
      durationSeconds: Number(duration),
    };
    fs.writeFileSync("/tmp/licitar-digital-summary.json", JSON.stringify(summary, null, 2));
    console.log(`Resumo salvo em: /tmp/licitar-digital-summary.json`);

  } catch (error) {
    console.error("Erro:", error);
  } finally {
    await closeBrowser();
  }
}

main();
