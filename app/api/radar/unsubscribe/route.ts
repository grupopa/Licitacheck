import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { verifyUnsubscribeToken } from "@/server/auth/unsubscribe-token";

export const dynamic = "force-dynamic";

const unsubscribeLogger = logger.child({ scope: "api-radar-unsubscribe" });

/**
 * GET /api/radar/unsubscribe?token=<token>
 *
 * Processes a one-click unsubscribe from digest emails.
 * Redirects to /radar/unsubscribe (page) with the result.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token")?.trim() ?? "";

  if (!token) {
    return NextResponse.redirect(
      new URL("/radar/unsubscribe?error=missing-token", request.nextUrl.origin)
    );
  }

  const result = verifyUnsubscribeToken(token);

  if (!result.ok) {
    unsubscribeLogger.warn("Invalid unsubscribe token.", { reason: result.reason });
    return NextResponse.redirect(
      new URL(`/radar/unsubscribe?error=${result.reason}`, request.nextUrl.origin)
    );
  }

  const { userId, mode } = result.payload;

  try {
    const updateData: Record<string, boolean> = {};

    if (mode === "daily" || mode === "all") {
      updateData.dailyOpportunityDigestEnabled = false;
    }

    if (mode === "weekly" || mode === "all") {
      updateData.weeklyOpportunityDigestEnabled = false;
      updateData.opportunityDigestEnabled = false;
    }

    await prisma.userBusinessProfile.updateMany({
      where: { userId },
      data: updateData
    });

    unsubscribeLogger.info("User unsubscribed from opportunity digest.", { userId, mode });

    return NextResponse.redirect(
      new URL(`/radar/unsubscribe?success=1&mode=${mode}`, request.nextUrl.origin)
    );
  } catch (error) {
    unsubscribeLogger.error("Failed to process unsubscribe.", { userId, mode, error });
    return NextResponse.redirect(
      new URL("/radar/unsubscribe?error=server-error", request.nextUrl.origin)
    );
  }
}
