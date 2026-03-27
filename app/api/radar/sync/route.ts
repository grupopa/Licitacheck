import { NextRequest, NextResponse } from "next/server";

import {
  getRadarOpportunityIndexStatus,
  syncRadarOpportunityIndex
} from "@/server/services/radar/radar-opportunity-service";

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

function assertCronAuthorized(request: NextRequest) {
  const expectedSecret = process.env.CRON_SECRET;
  const headerSecret = request.headers.get("X-Cron-Secret");

  if (!expectedSecret) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: "CRON_SECRET nao configurado no servidor."
        },
        {
          status: 500
        }
      )
    };
  }

  if (!headerSecret || headerSecret !== expectedSecret) {
    return {
      ok: false as const,
      response: NextResponse.json(
        {
          error: "Nao autorizado."
        },
        {
          status: 401
        }
      )
    };
  }

  return {
    ok: true as const
  };
}

export async function GET() {
  const status = await getRadarOpportunityIndexStatus();

  return NextResponse.json({
    status: "ok",
    radarIndex: status
  });
}

export async function POST(request: NextRequest) {
  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    const force = parseBooleanFlag(request.nextUrl.searchParams.get("force"));
    const maxPages = parseMaxPages(request.nextUrl.searchParams.get("max-pages"));
    const reason =
      request.nextUrl.searchParams.get("reason")?.trim() || "cron-api";

    await syncRadarOpportunityIndex({
      force,
      maxPages,
      reason
    });

    const status = await getRadarOpportunityIndexStatus();

    return NextResponse.json({
      success: true,
      force,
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
