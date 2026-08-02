import { NextResponse } from "next/server";

import {
  authenticateOAuthProfile,
  OAUTH_CODE_VERIFIER_COOKIE_NAME,
  OAUTH_COOKIE_PATH,
  OAUTH_INTENT_COOKIE_NAME,
  OAUTH_PROVIDER_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  parseOAuthIntent,
  parseOAuthProvider,
  resolveOAuthCallbackProfile,
  resolveOAuthCookieDomain
} from "@/server/auth/oauth-service";
import { buildAppAuthUrl, buildPublicSiteUrl } from "@/server/auth/auth-url";
import {
  getRequestMetadata,
  resolveAuthenticatedAppEntryPath,
  setCurrentSessionCookie
} from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import {
  clearRegistrationThrottle,
  recordFailedRegistrationAttempt
} from "@/server/infra/security/auth-throttle";

type Params = {
  params: Promise<{
    provider: string;
  }>;
};

const oauthCallbackLogger = logger.child({
  scope: "oauth-callback-route"
});

function clearOAuthCookies(response: NextResponse) {
  const clearOptions = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: serverEnv.NODE_ENV === "production",
    maxAge: 0,
    path: OAUTH_COOKIE_PATH,
    domain: resolveOAuthCookieDomain()
  };

  response.cookies.set(OAUTH_STATE_COOKIE_NAME, "", clearOptions);
  response.cookies.set(OAUTH_CODE_VERIFIER_COOKIE_NAME, "", clearOptions);
  response.cookies.set(OAUTH_PROVIDER_COOKIE_NAME, "", clearOptions);
  response.cookies.set(OAUTH_INTENT_COOKIE_NAME, "", clearOptions);
}

function buildErrorRedirect(intent: "login" | "register", error: string) {
  const pathname = intent === "register" ? "/register" : "/login";
  const url = new URL(buildPublicSiteUrl(pathname));
  url.searchParams.set("oauthError", error);
  return url;
}

function failOAuthCallback(message: string, code: string): never {
  throw new AppError({
    message,
    code,
    statusCode: 400,
    exposeMessage: true
  });
}

function decodeCookieValue(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export async function GET(request: Request, { params }: Params) {
  const url = new URL(request.url);
  const metadata = await getRequestMetadata().catch(() => ({
    userAgent: null,
    ipAddress: null
  }));
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookieMap = new Map(
    cookieHeader
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [key, ...value] = part.split("=");
        return [key, decodeCookieValue(value.join("="))] as const;
      })
  );
  const intent = parseOAuthIntent(cookieMap.get(OAUTH_INTENT_COOKIE_NAME));

  try {
    const { provider: providerParam } = await params;
    const provider = parseOAuthProvider(providerParam);
    const expectedProvider = cookieMap.get(OAUTH_PROVIDER_COOKIE_NAME);
    const expectedState = cookieMap.get(OAUTH_STATE_COOKIE_NAME);
    const actualState = url.searchParams.get("state");
    const code = url.searchParams.get("code");
    const providerError = url.searchParams.get("error");

    if (providerError) {
      failOAuthCallback("Não foi possível concluir o login com este provedor.", "OAUTH_DENIED");
    }

    if (!expectedState || !actualState || expectedState !== actualState) {
      failOAuthCallback("A sessão de login expirou. Tente novamente.", "OAUTH_STATE_INVALID");
    }

    if (expectedProvider !== provider) {
      failOAuthCallback("A sessão de login não confere com o provedor selecionado.", "OAUTH_PROVIDER_MISMATCH");
    }

    if (!code) {
      failOAuthCallback("Não foi possível concluir o login com este provedor.", "OAUTH_CODE_MISSING");
    }

    const profile = await resolveOAuthCallbackProfile({
      provider,
      code,
      codeVerifier: cookieMap.get(OAUTH_CODE_VERIFIER_COOKIE_NAME),
      appleUserPayload: url.searchParams.get("user")
    });
    const authResult = await authenticateOAuthProfile({
      profile,
      intent,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress
    });

    await clearRegistrationThrottle({
      email: profile.email ?? undefined,
      ipAddress: metadata.ipAddress
    });

    await setCurrentSessionCookie(authResult.session.token, authResult.session.expiresAt);

    const oauthCookieDomain = resolveOAuthCookieDomain();
    oauthCallbackLogger.info("OAuth callback completed successfully", {
      event: "oauth_callback_success",
      provider,
      intent,
      userId: authResult.user.id,
      oauthCookieDomain,
      sessionCookiePath: "/",
    });

    const redirectPath = await resolveAuthenticatedAppEntryPath(authResult.user.id);
    const response = NextResponse.redirect(buildAppAuthUrl(redirectPath));
    clearOAuthCookies(response);

    return response;
  } catch (error) {
    await recordFailedRegistrationAttempt({
      ipAddress: metadata.ipAddress
    }).catch(() => undefined);

    oauthCallbackLogger.warn("OAuth callback failed.", {
      intent,
      error
    });

    const response = NextResponse.redirect(buildErrorRedirect(intent, "callback"));
    clearOAuthCookies(response);

    return response;
  }
}
