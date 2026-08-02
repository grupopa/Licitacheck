import { createHash, randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

const registerSchema = z.object({
  pairingToken: z.string().min(1, "Token de pareamento é obrigatório."),
  deviceName: z.string().min(1).max(255),
  os: z.string().min(1).max(255),
  appVersion: z.string().min(1).max(50),
  machineId: z.string().min(1).max(128),
});

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function POST(request: Request) {
  try {
    const body = registerSchema.parse(await request.json());
    const pairingTokenHash = hashToken(body.pairingToken);

    // Find the pairing token
    const pairingToken = await prisma.agentPairingToken.findUnique({
      where: { tokenHash: pairingTokenHash },
      include: { user: { select: { id: true, name: true, companyName: true } } },
    });

    if (!pairingToken) {
      throw new AppError({
        message: "Token inválido ou expirado. Gere um novo token no site LicitaCheck.",
        code: "INVALID_TOKEN",
        statusCode: 401,
        exposeMessage: true,
      });
    }

    if (pairingToken.status !== "PENDING") {
      throw new AppError({
        message: "Este token já foi utilizado. Gere um novo token no site LicitaCheck.",
        code: "INVALID_TOKEN",
        statusCode: 401,
        exposeMessage: true,
      });
    }

    if (pairingToken.expiresAt <= new Date()) {
      // Mark as expired
      await prisma.agentPairingToken.update({
        where: { id: pairingToken.id },
        data: { status: "EXPIRED" },
      });

      throw new AppError({
        message: "Token expirado. Gere um novo token no site LicitaCheck.",
        code: "INVALID_TOKEN",
        statusCode: 401,
        exposeMessage: true,
      });
    }

    // Generate a permanent device token (32 bytes = 64 hex chars)
    const rawDeviceToken = randomBytes(32).toString("hex");
    const deviceTokenHash = hashToken(rawDeviceToken);

    // Create the device and mark pairing token as used in a transaction
    const device = await prisma.$transaction(async (tx: any) => {
      // Mark pairing token as used
      await tx.agentPairingToken.update({
        where: { id: pairingToken.id },
        data: { status: "USED", usedAt: new Date() },
      });

      // Check if device with same machineId already exists for this user
      const existingDevice = await tx.agentDevice.findFirst({
        where: {
          userId: pairingToken.userId,
          machineId: body.machineId,
          status: "ACTIVE",
        },
      });

      if (existingDevice) {
        // Update existing device with new token
        return tx.agentDevice.update({
          where: { id: existingDevice.id },
          data: {
            deviceName: body.deviceName,
            os: body.os,
            appVersion: body.appVersion,
            deviceTokenHash,
            lastSeenAt: new Date(),
          },
        });
      }

      // Create new device
      return tx.agentDevice.create({
        data: {
          userId: pairingToken.userId,
          deviceName: body.deviceName,
          machineId: body.machineId,
          os: body.os,
          appVersion: body.appVersion,
          deviceTokenHash,
          status: "ACTIVE",
          lastSeenAt: new Date(),
        },
      });
    });

    const clientName = pairingToken.user.companyName || pairingToken.user.name;

    return NextResponse.json(
      {
        clientId: pairingToken.userId,
        deviceId: device.id,
        deviceToken: rawDeviceToken,
        clientName,
        sasToken: pairingToken.userId,
        config: {},
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/agent/register",
      fallbackMessage: "Falha ao registrar dispositivo.",
    });
  }
}
