import { NextRequest, NextResponse } from "next/server";

import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/infra/security/cron-auth";
import { logger } from "@/server/infra/logging/logger";
import { dispatchOpportunityEmails } from "@/server/services/radar/radar-opportunity-email-service";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const dailyLogger = logger.child({
  scope: "api-radar-daily"
});

function parseBooleanFlag(value: string | null) {
  return ["1", "true", "yes", "on", "sim"].includes(String(value ?? "").trim().toLowerCase());
}

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      cron: getCronHealthSnapshot(),
      endpoint: "/api/radar/daily"
    },
    {
      headers: { "Cache-Control": "no-store" }
    }
  );
}

/**
 * POST /api/radar/daily
 *
 * Cron endpoint for the daily opportunity digest.
 * Fires every day at 08:00 São Paulo time (11:00 UTC).
 *
 * Railway cron example:
 *   0 11 * * *  curl -X POST https://<app>/api/radar/daily \
 *     -H "X-Cron-Secret: $CRON_SECRET"
 *
 * Query params:
 *   ?force=true      — bypass window-due check and job-lock dedup
 *   ?dry-run=true    — score and select without sending emails
 *   ?user-id=<id>    — target a single user (useful for testing)
 *   ?max-users=<n>   — cap the number of users processed (default 200)
 */
export async function POST(request: NextRequest) {
  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    const searchParams = request.nextUrl.searchParams;
    const force = parseBooleanFlag(searchParams.get("force"));
    const dryRun = parseBooleanFlag(searchParams.get("dry-run"));
    const userId = searchParams.get("user-id")?.trim() || undefined;
    const maxUsersRaw = Number(searchParams.get("max-users"));
    const maxUsers = Number.isFinite(maxUsersRaw) && maxUsersRaw > 0
      ? Math.trunc(maxUsersRaw)
      : undefined;

    const result = await dispatchOpportunityEmails({
      mode: "daily",
      userId,
      force,
      dryRun,
      maxUsers
    });

    return NextResponse.json(
      {
        ok: true,
        result: {
          mode: result.mode,
          processedUsers: result.processedUsers,
          matchedUsers: result.matchedUsers,
          queued: result.queued,
          sent: result.sent,
          skipped: result.skipped,
          failed: result.failed,
          windowKey: result.windowKey,
          diagnostics: result.diagnostics
        },
        dryRun
      },
      {
        headers: { "Cache-Control": "no-store" }
      }
    );
  } catch (error) {
    dailyLogger.error("Failed to dispatch daily opportunity digest.", { error });

    return NextResponse.json(
      { error: "Falha ao processar digest diario de oportunidades." },
      { status: 500 }
    );
  }
}
