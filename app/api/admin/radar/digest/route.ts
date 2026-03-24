import { NextResponse } from "next/server";

import { requireCurrentAdminForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { dispatchWeeklyOpportunityDigests } from "@/server/services/radar/radar-opportunity-digest-service";

export async function POST(request: Request) {
  try {
    await requireCurrentAdminForApi(request);
    const body = (await request.json().catch(() => ({}))) as {
      userId?: string;
      force?: boolean;
      dryRun?: boolean;
      maxUsers?: number;
    };

    const result = await dispatchWeeklyOpportunityDigests({
      userId: typeof body.userId === "string" ? body.userId : undefined,
      force: body.force === true,
      dryRun: body.dryRun === true,
      maxUsers: body.maxUsers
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
    return handleApiRouteError({
      error,
      route: "POST /api/admin/radar/digest",
      fallbackMessage: "Falha ao disparar digest semanal do Radar."
    });
  }
}
