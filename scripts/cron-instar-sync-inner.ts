/**
 * Background worker for Instar Technology sync.
 * Run via: node_modules/.bin/tsx scripts/cron-instar-sync-inner.ts [--dry-run]
 *
 * Runs outside the Next.js HTTP request lifecycle (~10 min for 490 portals × 1.2s).
 */

import { ingestStatePortalOpportunities } from "@/server/services/radar/state-portal-ingestion-service";
import { logger } from "@/server/infra/logging/logger";

const log = logger.child({ scope: "cron-instar-sync-inner" });

const dryRun = process.argv.includes("--dry-run");

async function main() {
  const startedAt = new Date();
  const startedMs = startedAt.getTime();

  log.info("Instar sync inner started", { dryRun });

  try {
    const summary = await ingestStatePortalOpportunities({
      sourceIds: ["instar"],
      maxPages: 999,
      dryRun,
    });

    const duration = ((Date.now() - startedMs) / 1000).toFixed(0);

    log.info("Instar sync inner completed", {
      found: summary.found,
      inserted: summary.inserted,
      skipped: summary.skipped,
      duplicateCandidates: summary.duplicateCandidatesMarked,
      errors: summary.errors,
      durationSeconds: Number(duration),
    });

    console.log(JSON.stringify({
      ok: true,
      source: "instar",
      dryRun,
      found: summary.found,
      inserted: summary.inserted,
      skipped: summary.skipped,
      duplicateCandidates: summary.duplicateCandidatesMarked,
      errors: summary.errors,
      errorDetails: summary.errors > 0 ? summary.errorDetails : undefined,
      durationSeconds: Number(duration),
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
    }));
  } catch (err) {
    log.error("Instar sync inner failed", { error: String(err) });
    console.error(JSON.stringify({
      ok: false,
      error: String(err),
      startedAt: startedAt.toISOString(),
    }));
    process.exit(1);
  }
}

main();
