import { NextResponse } from "next/server";

import { loginSchema } from "@/lib/validators";
import { authenticateUser } from "@/server/auth/auth-service";
import { buildAppAuthUrl } from "@/server/auth/auth-url";
import {
  resolveAuthenticatedAppEntryPath,
  getRequestMetadata,
  setCurrentSessionCookie
} from "@/server/auth/session";
import { DEFAULT_DASHBOARD_PATH } from "@/lib/constants";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import { serverEnv } from "@/server/config/env";

const loginLogger = logger.child({ scope: "auth-login" });

function isLocalOrCloudRunHostname(hostname: string) {
  const normalized = hostname.toLowerCase().trim();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "0.0.0.0"
  );
}

export async function POST(request: Request) {
  try {
    const payload = loginSchema.parse(await request.json());
    const metadata = await getRequestMetadata();
    const result = await authenticateUser({
      ...payload,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress
    });

    if (!result || !result.session) {
       throw new Error("Sessão não foi criada. Tente novamente.");
    }

    await setCurrentSessionCookie(result.session.token, result.session.expiresAt);

    const redirectPath = await resolveAuthenticatedAppEntryPath(result.user.id).catch((error) => {
      loginLogger.warn("Failed to resolve post-login redirect path; falling back to dashboard.", {
        userId: result.user.id,
        error
      });
      return DEFAULT_DASHBOARD_PATH;
    });
    const requestUrl = new URL(request.url);
    const redirectTo =
      serverEnv.NODE_ENV !== "production"
        ? new URL(redirectPath, requestUrl.origin).toString()
        : buildAppAuthUrl(redirectPath);

    return NextResponse.json(
      {
        ok: true,
        redirectTo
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
      fallbackMessage: "Falha ao entrar. Verifique suas credenciais e tente novamente."
    });
  }
}
