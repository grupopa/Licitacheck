/**
 * agent-auth.ts
 * Autenticação de dispositivos do monitor local via Bearer deviceToken.
 * Valida o token, verifica status ACTIVE, e retorna userId + deviceId.
 */

import { createHash } from "crypto";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";

export interface AgentAuthResult {
  userId: string;
  deviceId: string;
  deviceName: string;
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Extrai e valida o deviceToken do header Authorization.
 * Lança AppError se inválido/revogado/ausente.
 */
export async function requireAgentAuth(request: Request): Promise<AgentAuthResult> {
  const authHeader = request.headers.get("authorization");

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError({
      message: "Token de dispositivo ausente. Envie Authorization: Bearer {deviceToken}.",
      code: "MISSING_DEVICE_TOKEN",
      statusCode: 401,
      exposeMessage: true,
    });
  }

  const rawToken = authHeader.slice(7).trim();

  if (!rawToken) {
    throw new AppError({
      message: "Token de dispositivo vazio.",
      code: "MISSING_DEVICE_TOKEN",
      statusCode: 401,
      exposeMessage: true,
    });
  }

  const tokenHash = hashToken(rawToken);

  const device = await prisma.agentDevice.findUnique({
    where: { deviceTokenHash: tokenHash },
    select: {
      id: true,
      userId: true,
      deviceName: true,
      status: true,
    },
  });

  if (!device) {
    throw new AppError({
      message: "Token de dispositivo inválido.",
      code: "INVALID_DEVICE_TOKEN",
      statusCode: 401,
      exposeMessage: true,
    });
  }

  if (device.status === "REVOKED") {
    throw new AppError({
      message: "Este dispositivo foi revogado. Gere um novo token de pareamento no site.",
      code: "DEVICE_REVOKED",
      statusCode: 403,
      exposeMessage: true,
    });
  }

  return {
    userId: device.userId,
    deviceId: device.id,
    deviceName: device.deviceName,
  };
}
