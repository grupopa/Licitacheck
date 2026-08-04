/**
 * Cron: Licitar Digital Ingestion
 *
 * Fetches ALL auctions receiving proposals from Licitar Digital
 * and inserts into RadarOpportunityIndex.
 *
 * Schedule: Twice a week (Monday and Thursday at 6am BRT)
 * URL: POST https://app.licitacheck.com.br/api/cron/licitar-digital
 */

import { NextResponse } from "next/server";
import { logger } from "@/server/infra/logging/logger";
import { assertCronAuthorized } from "@/server/infra/security/cron-auth";
import { ingestStatePortalOpportunities } from "@/server/services/radar/state-portal-ingestion-service";

const log = logger.child({ scope: "cron-licitar-digital" });

export async function POST(request: Request) {
  const auth = assertCronAuthorized(request as any);
  if (!auth.ok) {
    return auth.response;
  }

  log.info("Licitar Digital cron started");

  const start = Date.now();

  try {
    const summary = await ingestStatePortalOpportunities({
      sourceIds: ["licitardigital"],
      maxPages: 999,
    });

    const duration = ((Date.now() - start) / 1000).toFixed(0);

    log.info("Licitar Digital cron completed", {
      found: summary.found,
      inserted: summary.inserted,
      skipped: summary.skipped,
      duration,
    });

    return NextResponse.json({
      ok: true,
      source: "licitardigital",
      found: summary.found,
      inserted: summary.inserted,
      skipped: summary.skipped,
      duplicateCandidates: summary.duplicateCandidatesMarked,
      errors: summary.errors,
      durationSeconds: Number(duration),
    });
  } catch (error) {
    log.error("Licitar Digital cron failed", { error: String(error) });
    return NextResponse.json(
      { ok: false, error: String(error) },
      { status: 500 }
    );
  }
}
