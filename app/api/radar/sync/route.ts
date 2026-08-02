import { NextRequest, NextResponse } from "next/server";

import {
  getRadarOpportunityIndexStatus,
  syncRadarOpportunityIndex
} from "@/server/services/radar/radar-opportunity-service";
import { assertCronAuthorized } from "@/server/infra/security/cron-auth";
import { requireFastCurrentUserForApi } from "@/server/auth/session";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function parseBooleanFlag(value: string | null) {
  if (!value) {
    return false;
  }

  return ["1", "true", "yes", "on", "sim"].includes(value.trim().toLowerCase());
}

function parseMaxPages(value: string | null) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 10 || parsed > 3000) {
    return undefined;
  }

  return Math.trunc(parsed);
}

export async function GET(request: NextRequest) {
  try {
    // Require authentication (throws AppError if not authenticated)
    await requireFastCurrentUserForApi(request);

    const status = await getRadarOpportunityIndexStatus();

    return NextResponse.json({
      status: "ok",
      radarIndex: status
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Falha ao verificar status do Radar.",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    const force = parseBooleanFlag(request.nextUrl.searchParams.get("force"));
    const incremental = parseBooleanFlag(request.nextUrl.searchParams.get("incremental"));
    const maxPages = parseMaxPages(request.nextUrl.searchParams.get("max-pages"));
    const reason =
      request.nextUrl.searchParams.get("reason")?.trim() || "cron-api";
    const useRestate = parseBooleanFlag(
      request.nextUrl.searchParams.get("restate")
    );

    // Delegate to Restate if configured and requested.
    // NOTE: When delegating to Restate, this endpoint returns immediately after
    // the workflow is submitted (fire-and-forget). The response confirms submission,
    // NOT completion. Monitor workflow status via Restate admin UI or the GET endpoint.
    const restateIngressUrl = process.env.RESTATE_INGRESS_URL;
    if (restateIngressUrl && useRestate) {
      const response = await fetch(
        `${restateIngressUrl}/RadarSyncWorkflow/runSync`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ maxPages, force, reason }),
        }
      );

      if (!response.ok) {
        return NextResponse.json(
          {
            error: "Falha ao disparar sync via Restate.",
            status: response.status,
          },
          { status: 502 }
        );
      }

      return NextResponse.json({
        success: true,
        delegatedTo: "restate",
        force,
        maxPages: maxPages ?? null,
      });
    }

    // Fallback: run sync inline (original behavior)
    await syncRadarOpportunityIndex({
      force,
      incremental,
      maxPages,
      reason
    });

    const status = await getRadarOpportunityIndexStatus();

    return NextResponse.json({
      success: true,
      force,
      incremental,
      maxPages: maxPages ?? null,
      status
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Falha ao sincronizar indice do Radar.",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      },
      {
        status: 500
      }
    );
  }
}
