import { NextResponse } from "next/server";

import { loginSchema } from "@/lib/validators";
import { authenticateUser } from "@/server/auth/auth-service";
import { buildAppAuthUrl } from "@/server/auth/auth-url";
import {
  resolveAuthenticatedAppEntryPath,
  getRequestMetadata,
  setCurrentSessionCookie
} from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export async function POST(request: Request) {
  try {
    const payload = loginSchema.parse(await request.json());
    const metadata = await getRequestMetadata();
    const result = await authenticateUser({
      ...payload,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress
    });

    await setCurrentSessionCookie(result.session.token, result.session.expiresAt);
    const redirectPath = await resolveAuthenticatedAppEntryPath(result.user.id);

    return NextResponse.json(
      {
        ok: true,
        redirectTo: buildAppAuthUrl(redirectPath)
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
      route: "POST /api/auth/login",
      fallbackMessage: "Falha ao entrar."
    });
  }
}
