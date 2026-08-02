import { createHash, randomBytes } from "crypto";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

const PAIRING_TOKEN_TTL_MINUTES = 30;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Gera token no formato LCT-XXXX-XXXX-XXXX (legível para copiar).
 * Usa caracteres alfanuméricos uppercase sem ambiguidade (sem 0/O, 1/I/L).
 */
function generateReadableToken(): string {
  const chars = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // sem 0,O,1,I,L
  const segments: string[] = [];

  for (let s = 0; s < 3; s++) {
    const bytes = randomBytes(4);
    let segment = "";
    for (let i = 0; i < 4; i++) {
      segment += chars[bytes[i] % chars.length];
    }
    segments.push(segment);
  }

  return `LCT-${segments[0]}-${segments[1]}-${segments[2]}`;
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    // Invalidate any existing pending tokens for this user
    await prisma.agentPairingToken.updateMany({
      where: {
        userId: user.id,
        status: "PENDING",
      },
      data: {
        status: "EXPIRED",
      },
    });

    // Generate a readable pairing token
    const rawToken = generateReadableToken();
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + PAIRING_TOKEN_TTL_MINUTES * 60 * 1000);

    await prisma.agentPairingToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        status: "PENDING",
      },
    });

    return NextResponse.json(
      {
        ok: true,
        token: rawToken,
        expiresAt: expiresAt.toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/agent/pairing-token",
      fallbackMessage: "Falha ao gerar token de pareamento.",
    });
  }
}
