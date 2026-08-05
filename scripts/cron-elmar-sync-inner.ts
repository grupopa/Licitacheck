/**
 * Background worker for Elmar Technology sync.
 * Run via: npx tsx scripts/cron-elmar-sync-inner.ts [--dry-run]
 */

import { ingestStatePortalOpportunities } from "@/server/services/radar/state-portal-ingestion-service";
import { logger } from "@/server/infra/logging/logger";

const log = logger.child({ scope: "cron-elmar-sync-inner" });

const dryRun = process.argv.includes("--dry-run");

async function main() {
  const startedAt = new Date();
  const startedMs = startedAt.getTime();

  log.info("Elmar sync inner started", { dryRun });

  try {
    const summary = await ingestStatePortalOpportunities({
      sourceIds: ["elmar"],
      maxPages: 999,
      dryRun,
    });

    const duration = ((Date.now() - startedMs) / 1000).toFixed(0);

    log.info("Elmar sync inner completed", {
      found: summary.found,
      inserted: summary.inserted,
      skipped: summary.skipped,
      duplicateCandidates: summary.duplicateCandidatesMarked,
      errors: summary.errors,
      durationSeconds: Number(duration),
    });

    console.log(JSON.stringify({
      ok: true,
      source: "elmar",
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
    log.error("Elmar sync inner failed", { error: String(err) });
    console.error(JSON.stringify({
      ok: false,
      error: String(err),
      startedAt: startedAt.toISOString(),
    }));
    process.exit(1);
  }
}

main();
