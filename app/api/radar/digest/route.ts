import { NextRequest, NextResponse } from "next/server";

import { logger } from "@/server/infra/logging/logger";
import { dispatchWeeklyOpportunityDigests } from "@/server/services/radar/radar-opportunity-digest-service";
import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/infra/security/cron-auth";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const digestLogger = logger.child({
  scope: "api-radar-digest"
});

function parseBooleanFlag(value: string | null) {
  if (!value) {
    return false;
  }

  return ["1", "true", "yes", "on", "sim"].includes(value.trim().toLowerCase());
}

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      cron: getCronHealthSnapshot(),
      endpoint: "/api/radar/digest"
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
    const useRestate = parseBooleanFlag(searchParams.get("restate"));

    // Delegate to Restate if configured and requested.
    // Returns immediately after submission (async). Monitor via Restate admin.
    const restateIngressUrl = process.env.RESTATE_INGRESS_URL;
    if (restateIngressUrl && useRestate) {
      const response = await fetch(
        `${restateIngressUrl}/DigestWorkflow/sendWeeklyDigest`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }
      );

      if (!response.ok) {
        return NextResponse.json(
          { error: "Falha ao disparar digest via Restate.", status: response.status },
          { status: 502 }
        );
      }

      return NextResponse.json(
        { success: true, delegatedTo: "restate" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Fallback: run inline (original behavior)
    const result = await dispatchWeeklyOpportunityDigests({
      userId,
      force,
      dryRun
    });

    return NextResponse.json(
      {
        success: true,
        result: {
          processed: result.processedUsers,
          queued: result.queued,
          sent: result.sent,
          skipped: result.skipped,
          failed: result.failed,
          weekKey: result.windowKey,
          dryRun
        }
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    digestLogger.error("Failed to dispatch radar digest.", {
      error
    });

    return NextResponse.json(
      {
        error: "Falha ao enviar digests de licitacoes."
      },
      {
        status: 500
      }
    );
  }
}
