import { NextRequest, NextResponse } from "next/server";

import { logger } from "@/server/infra/logging/logger";
import { dispatchOpportunityBidAutomation } from "@/server/services/opportunity/opportunity-bid-automation-service";
import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/infra/security/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const bidAutomationRouteLogger = logger.child({
  scope: "api-opportunities-bidding-automation"
});

function parseBooleanFlag(value: string | null) {
  if (!value) {
    return false;
  }

  return ["1", "true", "yes", "on", "sim"].includes(value.trim().toLowerCase());
}

function parseIntegerQuery(value: string | null) {
  if (!value) {
    return undefined;
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return undefined;
  }

  return Math.trunc(numeric);
}

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      cron: getCronHealthSnapshot(),
      endpoint: "/api/opportunities/bidding/automation"
    },
    {
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}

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
    const maxProfiles = parseIntegerQuery(searchParams.get("max-profiles"));

    const result = await dispatchOpportunityBidAutomation({
      userId,
      force,
      dryRun,
      maxProfiles
    });

    return NextResponse.json(
      {
        ok: true,
        result
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    bidAutomationRouteLogger.error("Failed to dispatch bid automation cycle from cron route.", {
      error
    });

    return NextResponse.json(
      {
        error: "Falha ao executar ciclo de automação de lances."
      },
      {
        status: 500
      }
    );
  }
}
