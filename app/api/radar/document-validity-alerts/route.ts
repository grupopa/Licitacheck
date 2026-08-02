import { NextRequest, NextResponse } from "next/server";

import { logger } from "@/server/infra/logging/logger";
import { dispatchDailyDocumentValidityAlerts } from "@/server/services/compliance/document-validity-alert-service";
import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/infra/security/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const documentValidityRouteLogger = logger.child({
  scope: "api-document-validity-alerts"
});

function parseBooleanFlag(value: string | null) {
  if (!value) {
    return false;
  }

  return ["1", "true", "yes", "on", "sim"].includes(value.trim().toLowerCase());
}

function parsePlanKey(value: string | null) {
  if (!value) {
    return undefined;
  }

  const normalized = value.trim().toUpperCase();
  if (
    normalized === "FREE_TRIAL" ||
    normalized === "STARTER" ||
    normalized === "PRO" ||
    normalized === "ENTERPRISE"
  ) {
    return normalized;
  }

  return undefined;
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
      endpoint: "/api/radar/document-validity-alerts"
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
    const maxUsers = parseIntegerQuery(searchParams.get("max-users"));
    const windowDays = parseIntegerQuery(searchParams.get("window-days"));
    const planKey = parsePlanKey(searchParams.get("plan-key"));

    const result = await dispatchDailyDocumentValidityAlerts({
      userId,
      force,
      dryRun,
      maxUsers,
      windowDays,
      planKey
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
    documentValidityRouteLogger.error("Failed to dispatch document validity alerts from cron route.", {
      error
    });

    return NextResponse.json(
      {
        error: "Falha ao disparar alertas de validade documental."
      },
      {
        status: 500
      }
    );
  }
}
