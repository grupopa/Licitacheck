import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

/**
 * GET /api/agent/devices — Lista dispositivos do usuário logado.
 */
export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    const devices = await prisma.agentDevice.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        deviceName: true,
        machineId: true,
        os: true,
        appVersion: true,
        status: true,
        lastSeenAt: true,
        createdAt: true,
        revokedAt: true,
      },
    });

    return NextResponse.json(
      { ok: true, devices },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/agent/devices",
      fallbackMessage: "Falha ao listar dispositivos.",
    });
  }
}

/**
 * DELETE /api/agent/devices — Revoga um dispositivo pelo id (body: { deviceId }).
 */
export async function DELETE(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { deviceId } = (await request.json()) as { deviceId?: string };

    if (!deviceId) {
      return NextResponse.json(
        { error: "deviceId é obrigatório.", code: "VALIDATION_ERROR" },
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
      route: "DELETE /api/agent/devices",
      fallbackMessage: "Falha ao revogar dispositivo.",
    });
  }
}
