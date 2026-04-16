import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { opportunityBidSimulationSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { simulateOpportunityBidding } from "@/server/services/opportunity/opportunity-bid-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = opportunityBidSimulationSchema.parse(await request.json().catch(() => ({})));
    const simulation = await simulateOpportunityBidding({
      userId: user.id,
      analysisId: id,
      rounds: payload.rounds
    });

    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);

    return NextResponse.json({
      ok: true,
      simulation
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/opportunities/[id]/bidding/simulate",
      fallbackMessage: "Falha ao simular estratégia de lance.",
      context: {
        analysisId: id
      }
    });
  }
}

