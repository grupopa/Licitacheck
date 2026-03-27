import { NextRequest, NextResponse } from "next/server";

import { cleanupExpiredRejectedOpportunities } from "@/server/services/analysis-service";
import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/security/cron-auth";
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
  return NextResponse.json({
    status: "ok",
    cron: getCronHealthSnapshot(),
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
    const [opportunityCleanup, lgpdCleanup] = await Promise.all([
      cleanupExpiredRejectedOpportunities({
        userId,
        dryRun
      }),
      cleanupExpiredPrivacyRecords({
        dryRun
      })
    ]);

    return NextResponse.json({
      success: true,
      opportunities: opportunityCleanup,
      lgpd: lgpdCleanup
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
