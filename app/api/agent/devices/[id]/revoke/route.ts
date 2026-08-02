import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

/**
 * POST /api/agent/devices/:id/revoke
 * Revoga um dispositivo vinculado ao usuário logado.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id: deviceId } = await params;

    if (!deviceId) {
      return NextResponse.json(
        { error: "ID do dispositivo é obrigatório.", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    // Ensure device belongs to user
    const device = await prisma.agentDevice.findFirst({
      where: { id: deviceId, userId: user.id },
    });

    if (!device) {
      return NextResponse.json(
        { error: "Dispositivo não encontrado.", code: "NOT_FOUND" },
        { status: 404 }
      );
    }

    if (device.status === "REVOKED") {
      return NextResponse.json(
        { ok: true, message: "Dispositivo já estava revogado." },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    await prisma.agentDevice.update({
      where: { id: deviceId },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
      },
    });

    return NextResponse.json(
      { ok: true, message: "Dispositivo revogado com sucesso." },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/agent/devices/:id/revoke",
      fallbackMessage: "Falha ao revogar dispositivo.",
    });
  }
}
