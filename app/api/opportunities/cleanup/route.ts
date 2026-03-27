import { NextRequest, NextResponse } from "next/server";

import { cleanupExpiredRejectedOpportunities } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

function parseBooleanFlag(value: string | null) {
  if (!value) {
    return false;
  }

  return ["1", "true", "yes", "on", "sim"].includes(value.trim().toLowerCase());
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
        { status: 500 }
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
        { status: 401 }
      )
    };
  }

  return {
    ok: true as const
  };
}

export async function GET() {
  const expectedSecret = process.env.CRON_SECRET;

  return NextResponse.json({
    status: "ok",
    hasSecret: !!expectedSecret,
    endpoint: "/api/opportunities/cleanup"
  });
}

export async function POST(request: NextRequest) {
  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    const dryRun = parseBooleanFlag(request.nextUrl.searchParams.get("dry-run"));
    const userId = request.nextUrl.searchParams.get("user-id")?.trim() || undefined;
    const result = await cleanupExpiredRejectedOpportunities({
      userId,
      dryRun
    });

    return NextResponse.json({
      success: true,
      ...result
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Falha ao limpar oportunidades rejeitadas expiradas.",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      },
      { status: 500 }
    );
  }
}
