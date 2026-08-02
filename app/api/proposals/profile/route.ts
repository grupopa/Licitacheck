import { NextResponse } from "next/server";

import { proposalProfileSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { upsertProposalProfile } from "@/server/services/proposal-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const profile = await prisma.proposalProfile.findUnique({
      where: {
        userId: user.id
      }
    });

    return NextResponse.json({ ok: true, profile });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/proposals/profile",
      fallbackMessage: "Falha ao carregar dados da empresa."
    });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = proposalProfileSchema.parse(await request.json());
    const profile = await upsertProposalProfile(user.id, payload);

    return NextResponse.json({ ok: true, profile });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PUT /api/proposals/profile",
      fallbackMessage: "Falha ao salvar dados da empresa."
    });
  }
}
