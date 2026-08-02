import { NextResponse } from "next/server";

import { getRequestMetadata } from "@/server/auth/session";
import {
  createOAuthStart,
  OAUTH_CODE_VERIFIER_COOKIE_NAME,
  OAUTH_COOKIE_PATH,
  OAUTH_INTENT_COOKIE_NAME,
  OAUTH_PROVIDER_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  parseOAuthIntent,
  parseOAuthProvider,
  resolveOAuthCookieDomain
} from "@/server/auth/oauth-service";
import { buildPublicSiteUrl } from "@/server/auth/auth-url";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import {
  assertRegistrationAttemptAllowed,
  recordFailedRegistrationAttempt
} from "@/server/infra/security/auth-throttle";

type Params = {
  params: Promise<{
    provider: string;
  }>;
};

const oauthRouteLogger = logger.child({
  scope: "oauth-start-route"
});

function applyOAuthCookie(
  response: NextResponse,
  name: string,
  value: string,
  maxAgeSeconds = 10 * 60
) {
  const domain = resolveOAuthCookieDomain();

  response.cookies.set(name, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: maxAgeSeconds,
    path: OAUTH_COOKIE_PATH,
    ...(domain ? { domain } : {})
  });
}

function buildErrorRedirect(intent: "login" | "register", error: string) {
  const pathname = intent === "register" ? "/register" : "/login";
  const url = new URL(buildPublicSiteUrl(pathname));
  url.searchParams.set("oauthError", error);
  return url.toString();
}

export async function GET(request: Request, { params }: Params) {
  const searchParams = new URL(request.url).searchParams;
  const intent = parseOAuthIntent(searchParams.get("intent"));

  try {
    const { provider: providerParam } = await params;
    const provider = parseOAuthProvider(providerParam);

    const metadata = await getRequestMetadata();
    await assertRegistrationAttemptAllowed({
      ipAddress: metadata.ipAddress
    });

    const start = createOAuthStart(provider);
    const response = NextResponse.redirect(start.authorizationUrl);

    applyOAuthCookie(response, OAUTH_STATE_COOKIE_NAME, start.state);
    applyOAuthCookie(response, OAUTH_PROVIDER_COOKIE_NAME, provider);
    applyOAuthCookie(response, OAUTH_INTENT_COOKIE_NAME, intent);

    if (start.codeVerifier) {
      applyOAuthCookie(response, OAUTH_CODE_VERIFIER_COOKIE_NAME, start.codeVerifier);
    }

    oauthRouteLogger.info("Started OAuth login.", {
      provider,
      intent
    });

    return response;
  } catch (error) {
    const isConfigurationError =
      error instanceof AppError && error.code === "OAUTH_PROVIDER_NOT_CONFIGURED";

    if (!isConfigurationError) {
      const metadata = await getRequestMetadata().catch(() => ({
        ipAddress: null
      }));
      await recordFailedRegistrationAttempt({
        ipAddress: metadata.ipAddress
      }).catch(() => undefined);
    }

    oauthRouteLogger.warn("OAuth login start failed.", {
      intent,
      error
    });

    return NextResponse.redirect(buildErrorRedirect(intent, isConfigurationError ? "config" : "start"));
  }
}
