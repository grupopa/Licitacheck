import { NextResponse } from "next/server";
import { z } from "zod";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { getRequestMetadata, setCurrentSessionCookie, createUserSession } from "@/server/auth/session";
import { getAdminPermissionSet } from "@/server/admin/admin-permission-service";
import { resolveAdminPortalHomePath } from "@/server/auth/admin-portal";

const mfaSchema = z.object({
  tokenId: z.string(),
  code: z.string().length(6)
});

export async function POST(request: Request) {
  try {
    const payload = mfaSchema.parse(await request.json());
    
    // Find the token
    const token = await prisma.adminMfaToken.findUnique({
      where: { id: payload.tokenId },
      include: { user: true }
    });

    if (!token) {
      throw new AppError({
        message: "Sessão inválida ou expirada. Faça login novamente.",
        code: "MFA_TOKEN_NOT_FOUND",
        statusCode: 401,
        exposeMessage: true
      });
    }

    if (token.expiresAt < new Date()) {
      await prisma.adminMfaToken.delete({ where: { id: token.id } });
      throw new AppError({
        message: "Seu código de acesso expirou. Faça login novamente.",
        code: "MFA_TOKEN_EXPIRED",
        statusCode: 401,
        exposeMessage: true
      });
    }

    if (token.code !== payload.code) {
      throw new AppError({
        message: "Código de acesso incorreto.",
        code: "MFA_CODE_INVALID",
        statusCode: 401,
        exposeMessage: true
      });
    }

    // Success! Generate the actual session
    const metadata = await getRequestMetadata();
    const session = await createUserSession({
      userId: token.user.id,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress
    });

    await setCurrentSessionCookie(session.token, session.expiresAt);
    const permissionSet = await getAdminPermissionSet(token.user.id);
    const redirectPath = resolveAdminPortalHomePath(permissionSet);

    // cleanup token
    await prisma.adminMfaToken.delete({ where: { id: token.id } });

    return NextResponse.json(
      {
        ok: true,
        redirectTo: redirectPath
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
      route: "POST /api/auth/admin-login-mfa",
      fallbackMessage: "Falha na verificação de segurança."
    });
  }
}
