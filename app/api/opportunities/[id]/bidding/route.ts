import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { opportunityBidProfileUpdateSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  getOpportunityBidBundle,
  upsertOpportunityBidProfile
} from "@/server/services/opportunity/opportunity-bid-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const result = await getOpportunityBidBundle({
      userId: user.id,
      analysisId: id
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
      route: "GET /api/opportunities/[id]/bidding",
      fallbackMessage: "Falha ao carregar estratégia de lance.",
      context: {
        analysisId: id
      }
    });
  }
}

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = opportunityBidProfileUpdateSchema.parse(await request.json());
    const profile = await upsertOpportunityBidProfile({
      userId: user.id,
      analysisId: id,
      mode: payload.mode,
      isEnabled: payload.isEnabled,
      initialBidCents: payload.initialBidCents,
      minBidCents: payload.minBidCents,
      maxBidCents: payload.maxBidCents,
      decrementStepCents: payload.decrementStepCents,
      maxRounds: payload.maxRounds,
      targetWinRate: payload.targetWinRate,
      strategyNotes: payload.strategyNotes
    });

    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);
    revalidatePath("/opportunities");

    return NextResponse.json({
      ok: true,
      profile
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/opportunities/[id]/bidding",
      fallbackMessage: "Falha ao atualizar estratégia de lance.",
      context: {
        analysisId: id
      }
    });
  }
}

