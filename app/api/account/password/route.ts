import { NextResponse } from "next/server";

import { accountChangePasswordSchema } from "@/lib/validators";
import { changePasswordForAuthenticatedUser } from "@/server/auth/password-reset";
import {
  clearCurrentSessionCookie,
  getRequestMetadata,
  requireCurrentUserForApi,
  resolveCurrentSessionTokenHashFromRequest
} from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export async function POST(request: Request) {
  try {
    const currentUser = await requireCurrentUserForApi(request);
    const payload = accountChangePasswordSchema.parse(await request.json());
    const keepSessionTokenHash = resolveCurrentSessionTokenHashFromRequest(request);
    const metadata = await getRequestMetadata();

    await changePasswordForAuthenticatedUser({
      userId: currentUser.id,
      currentPassword: payload.currentPassword,
      newPassword: payload.newPassword,
      keepSessionTokenHash,
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent
    });

    if (!keepSessionTokenHash) {
      await clearCurrentSessionCookie();
      return NextResponse.json(
        {
          ok: true,
          requiresRelogin: true,
          redirectTo: "/login?session=renovada"
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        requiresRelogin: false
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
      route: "POST /api/account/password",
      fallbackMessage: "Falha ao alterar senha da conta."
    });
  }
}
