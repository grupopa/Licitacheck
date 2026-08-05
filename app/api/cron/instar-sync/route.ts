/**
 * Cron: Instar Tecnologia Ingestion
 *
 * Fetches licitations from all 490 Instar Technology portals
 * (prefeituras, câmaras, autarquias) across 17 Brazilian states
 * and inserts into RadarOpportunityIndex via the state portal ingestion pipeline.
 *
 * Schedule: Twice a week (Monday and Thursday at 6am BRT)
 * URL: POST https://app.licitacheck.com.br/api/cron/instar-sync
 * Header: X-Cron-Secret: <CRON_SECRET>
 *
 * Body (optional):
 *   { "dryRun": true }  — count results without persisting
 */

import { NextResponse } from "next/server";
import { logger } from "@/server/infra/logging/logger";
import { assertCronAuthorized } from "@/server/infra/security/cron-auth";
import { ingestStatePortalOpportunities } from "@/server/services/radar/state-portal-ingestion-service";

const log = logger.child({ scope: "cron-instar-sync" });

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = assertCronAuthorized(request as any);
  if (!auth.ok) {
    return auth.response;
  }

  const startedAt = new Date();

  let body: { dryRun?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    // no body — use defaults
  }

  log.info("Instar sync cron started", {
    dryRun: body.dryRun ?? false,
  });

  const start = Date.now();

  try {
    // ingestStatePortalOpportunities calls instarConnector.search() internally,
    // respecting tenderConfig.rateLimitMs per portal (~1.2s × 490 ≈ 10 min total).
    const summary = await ingestStatePortalOpportunities({
      sourceIds: ["instar"],
      maxPages: 999,
      dryRun: body.dryRun ?? false,
    });

    const duration = ((Date.now() - start) / 1000).toFixed(0);

    log.info("Instar sync cron completed", {
      found: summary.found,
      inserted: summary.inserted,
      skipped: summary.skipped,
      duplicateCandidates: summary.duplicateCandidatesMarked,
      errors: summary.errors,
      duration,
    });

    return NextResponse.json(
      {
        ok: true,
        source: "instar",
        dryRun: body.dryRun ?? false,
        found: summary.found,
        inserted: summary.inserted,
        skipped: summary.skipped,
        duplicateCandidates: summary.duplicateCandidatesMarked,
        errors: summary.errors,
        errorDetails: summary.errors > 0 ? summary.errorDetails : undefined,
        durationSeconds: Number(duration),
        startedAt: startedAt.toISOString(),
      },
      {
        headers: {
          "Cache-Control": "no-store",
          "X-Cron-Triggered": startedAt.toISOString(),
        },
      }
    );
  } catch (error) {
    log.error("Instar sync cron failed", { error: String(error) });
    return NextResponse.json(
      { ok: false, error: String(error) },
      { status: 500 }
    );
  }
}
