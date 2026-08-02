import { NextRequest, NextResponse } from "next/server";

import { cleanupExpiredRejectedOpportunities, cleanupExpiredAndRejectedOpportunities } from "@/server/services/analysis-service";
import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/infra/security/cron-auth";
import { cleanupExpiredPrivacyRecords } from "@/server/services/privacy/privacy-service";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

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
      endpoint: "/api/opportunities/cleanup"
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

    const dryRun = parseBooleanFlag(request.nextUrl.searchParams.get("dry-run"));
    const userId = request.nextUrl.searchParams.get("user-id")?.trim() || undefined;
    const useRestate = parseBooleanFlag(request.nextUrl.searchParams.get("restate"));

    // Delegate to Restate if configured and requested.
    // Returns immediately after submission (async). Monitor via Restate admin.
    const restateIngressUrl = process.env.RESTATE_INGRESS_URL;
    if (restateIngressUrl && useRestate) {
      const response = await fetch(
        `${restateIngressUrl}/OpportunityCleanupWorkflow/runCleanup`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dryRun }),
        }
      );

      if (!response.ok) {
        return NextResponse.json(
          { error: "Falha ao disparar cleanup via Restate.", status: response.status },
          { status: 502 }
        );
      }

      return NextResponse.json(
        { success: true, delegatedTo: "restate", dryRun },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Fallback: run inline (original behavior)
    const [opportunityCleanup, expiredCleanup, lgpdCleanup] = await Promise.all([
      cleanupExpiredRejectedOpportunities({
        userId,
        dryRun
      }),
      cleanupExpiredAndRejectedOpportunities({
        userId,
        dryRun
      }),
      cleanupExpiredPrivacyRecords({
        dryRun
      })
    ]);

    return NextResponse.json(
      {
        success: true,
        opportunities: opportunityCleanup,
        expiredOpportunities: expiredCleanup,
        lgpd: lgpdCleanup
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "Falha ao executar limpeza automatica."
      },
      { status: 500 }
    );
  }
}
