import { NextRequest, NextResponse } from "next/server";

import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/infra/security/cron-auth";
import { logger } from "@/server/infra/logging/logger";
import {
  dispatchOpportunityEmailScheduler,
  dispatchOpportunityEmails,
  processOpportunityEmailQueue
} from "@/server/services/radar/radar-opportunity-email-service";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const opportunityEmailRouteLogger = logger.child({
  scope: "api-radar-opportunity-email"
});

function parseBooleanFlag(value: string | null) {
  return ["1", "true", "yes", "on", "sim"].includes(String(value ?? "").trim().toLowerCase());
}

function parseMode(value: string | null) {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "immediate" || normalized === "daily" || normalized === "weekly") {
    return normalized;
  }

  return "all";
}

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      cron: getCronHealthSnapshot(),
      endpoint: "/api/radar/opportunity-email"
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
    const dryRun = parseBooleanFlag(searchParams.get("dry-run"));
    const force = parseBooleanFlag(searchParams.get("force"));
    const queueOnly = parseBooleanFlag(searchParams.get("queue-only"));
    const mode = parseMode(searchParams.get("mode"));
    const userId = searchParams.get("user-id")?.trim() || undefined;
    const maxUsersRaw = Number(searchParams.get("max-users"));
    const maxUsers = Number.isFinite(maxUsersRaw) ? Math.trunc(maxUsersRaw) : undefined;
    const useRestate = parseBooleanFlag(searchParams.get("restate"));

    // Delegate to Restate if configured and requested.
    // Returns immediately after submission (async). Monitor via Restate admin.
    const restateIngressUrl = process.env.RESTATE_INGRESS_URL;
    if (restateIngressUrl && useRestate && mode === "daily") {
      const response = await fetch(
        `${restateIngressUrl}/DigestWorkflow/sendDailyDigest`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );

      if (!response.ok) {
        return NextResponse.json(
          { error: "Falha ao disparar daily digest via Restate.", status: response.status },
          { status: 502 }
        );
      }

      return NextResponse.json(
        { ok: true, delegatedTo: "restate", mode },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Fallback: run inline (original behavior)
    const result = queueOnly
      ? await processOpportunityEmailQueue()
      : userId && mode !== "all"
        ? await dispatchOpportunityEmails({
            mode,
            userId,
            force,
            dryRun,
            maxUsers
          })
        : await dispatchOpportunityEmailScheduler({
            mode,
            dryRun,
            maxUsers
          });

    return NextResponse.json(
      {
        ok: true,
        result,
        dryRun
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    opportunityEmailRouteLogger.error("Failed to dispatch opportunity e-mail engine.", {
      error
    });

    return NextResponse.json(
      {
        error: "Falha ao processar e-mails de oportunidades."
      },
      {
        status: 500
      }
    );
  }
}
