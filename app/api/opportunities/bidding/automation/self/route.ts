import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  dispatchOpportunityBidAutomation,
  getUserBidAutomationSummary
} from "@/server/services/opportunity/opportunity-bid-automation-service";

const runSelfAutomationSchema = z.object({
  force: z.coerce.boolean().default(true),
  dryRun: z.coerce.boolean().default(false),
  maxProfiles: z.coerce.number().int().min(1).max(200).optional()
});

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const summary = await getUserBidAutomationSummary({
      userId: user.id,
      limit: 12
    });

    return NextResponse.json(
      {
        ok: true,
        summary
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
      route: "GET /api/opportunities/bidding/automation/self",
      fallbackMessage: "Falha ao carregar status da automacao de lances."
    });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = runSelfAutomationSchema.parse(await request.json().catch(() => ({})));
    const result = await dispatchOpportunityBidAutomation({
      userId: user.id,
      force: payload.force,
      dryRun: payload.dryRun,
      maxProfiles: payload.maxProfiles ?? 30
    });
    const summary = await getUserBidAutomationSummary({
      userId: user.id,
      limit: 12
    });

    return NextResponse.json(
      {
        ok: true,
        result,
        summary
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
      route: "POST /api/opportunities/bidding/automation/self",
      fallbackMessage: "Falha ao executar rodada de automacao de lances."
    });
  }
}
