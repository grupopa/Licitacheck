import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { handleApiRouteError } from "@/server/http/api-response";
import { setCurrentSessionCookie, createUserSession } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";

const mfaSchema = z.object({
  tokenId: z.string().min(1),
  code: z.string().length(6)
});

export async function POST(request: NextRequest) {
  const route = "POST /api/auth/admin-login/mfa";

  try {
    const body = mfaSchema.parse(await request.json());

    const mfaToken = await prisma.adminMfaToken.findUnique({
      where: { id: body.tokenId }
    });

    if (!mfaToken || mfaToken.expiresAt < new Date()) {
      throw new AppError({
        message: "Codigo invalido ou expirado. Solicite um novo codigo.",
        code: "MFA_INVALID",
        statusCode: 401,
        exposeMessage: true
      });
    }

    if (mfaToken.code !== body.code) {
      throw new AppError({
        message: "Codigo incorreto.",
        code: "MFA_WRONG_CODE",
        statusCode: 401,
        exposeMessage: true
      });
    }

    await prisma.adminMfaToken.delete({
      where: { id: body.tokenId }
    });

    const user = await prisma.user.findUnique({
      where: { id: mfaToken.userId }
    });

    if (!user || user.role !== "ADMIN") {
      throw new AppError({
        message: "Acesso não autorizado.",
        code: "UNAUTHORIZED",
        statusCode: 403,
        exposeMessage: true
      });
    }

    const session = await createUserSession({
      userId: user.id,
      userAgent: request.headers.get("user-agent") ?? null,
      ipAddress: request.headers.get("x-forwarded-for") ?? null
    });

    await setCurrentSessionCookie(session.token, session.expiresAt);

    return NextResponse.json({ ok: true, redirectTo: "/admin" });
  } catch (error) {
    return handleApiRouteError({
      error,
      route,
      fallbackMessage: "Falha ao verificar codigo de acesso."
    });
  }
}
