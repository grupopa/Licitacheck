import { NextResponse } from "next/server";

import { loginSchema } from "@/lib/validators";
import { getAdminPermissionSet } from "@/server/admin/admin-permission-service";
import { resolveAdminPortalHomePath } from "@/server/auth/admin-portal";
import { authenticateUser } from "@/server/auth/auth-service";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  getRequestMetadata,
  setCurrentSessionCookie
} from "@/server/auth/session";

export async function POST(request: Request) {
  try {
    const payload = loginSchema.parse(await request.json());
    const metadata = await getRequestMetadata();
    const result = await authenticateUser({
      ...payload,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress
    });

    if (result.user.role !== "ADMIN") {
      throw new AppError({
        message: "Acesso restrito ao portal administrativo.",
        code: "ADMIN_ACCESS_REQUIRED",
        statusCode: 403,
        exposeMessage: true
      });
    }

    await setCurrentSessionCookie(result.session.token, result.session.expiresAt);
    const permissionSet = await getAdminPermissionSet(result.user.id);
    const redirectPath = resolveAdminPortalHomePath(permissionSet);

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
      route: "POST /api/auth/admin-login",
      fallbackMessage: "Falha ao entrar no painel administrativo."
    });
  }
}
