import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/infra/database/db";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    const analysis = await prisma.analysis.create({
      data: {
        userId: user.id,
        caseName: "Proposta independente",
        agency: "Cliente direto",
        editalNumber: `STANDALONE-${Date.now()}`,
        sessionDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        kind: "OPPORTUNITY_SCOUT",
        status: "OPEN",
        opportunityPipelineStage: "NOVA_OPORTUNIDADE",
      },
    });

    return NextResponse.json({ id: analysis.id, redirectTo: `/opportunities/${analysis.id}/proposal` });
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/proposals/standalone", fallbackMessage: "Falha ao criar proposta independente." });
  }
}
