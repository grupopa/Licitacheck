/**
 * Licitar Digital — Cron job script
 *
 * Runs the full ingestion of auctions receiving proposals.
 * Designed to be called by cron-job.org or similar scheduler.
 *
 * Schedule: Twice a week (Monday and Thursday at 6am BRT)
 *
 * Usage:
 *   npx tsx scripts/cron-licitar-digital.ts
 */

import "dotenv/config";
import { licitarDigitalConnector } from "../src/tenders/connectors/licitarDigitalConnector";
import { closeBrowser } from "../server/integrations/licitar-digital/browser-client";

const CRON_SECRET = process.env["CRON_SECRET"];

async function main() {
  // Verify cron secret if set
  if (CRON_SECRET) {
    const authHeader = process.env["CRON_AUTH_HEADER"];
    if (authHeader !== CRON_SECRET) {
      console.error("Unauthorized: Invalid CRON_SECRET");
      process.exit(1);
    }
  }

  console.log(`[${new Date().toISOString()}] Licitar Digital cron started`);

  const start = Date.now();

  try {
    const results = await licitarDigitalConnector.search({ keywords: [] });
    const duration = ((Date.now() - start) / 1000).toFixed(0);

    // Stats
    const ufCounts: Record<string, number> = {};
    for (const r of results) {
      ufCounts[r.uf ?? "N/A"] = (ufCounts[r.uf ?? "N/A"] ?? 0) + 1;
    }

    console.log(`[${new Date().toISOString()}] Licitar Digital cron completed`);
    console.log(`  Total: ${results.length} auctions`);
    console.log(`  Duration: ${duration}s`);
    console.log(`  By UF:`, ufCounts);

    // Output JSON for logging/monitoring
    const summary = {
      timestamp: new Date().toISOString(),
      source: "licitardigital",
      total: results.length,
      byUf: ufCounts,
      durationSeconds: Number(duration),
    };
    console.log(JSON.stringify(summary));
  } catch (error) {
    console.error(`[${new Date().toISOString()}] Licitar Digital cron failed:`, error);
    process.exit(1);
  } finally {
    await closeBrowser();
  }
}

main();
