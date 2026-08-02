import { Apple, decodeIdToken, generateCodeVerifier, generateState, Google, MicrosoftEntraId } from "arctic";
import { Buffer } from "node:buffer";
import { Prisma } from "@prisma/client";

import { buildAppAuthUrl } from "@/server/auth/auth-url";
import {
  buildInsensitiveEmailFilter,
  normalizeEmailAddress
} from "@/server/auth/email-address";
import { createUserSession } from "@/server/auth/session";
import { ensureUserSubscription } from "@/server/billing/plan-service";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { isUserBlocked } from "@/server/admin/admin-access-service";
import { ensureRegistrationConsents } from "@/server/services/privacy/privacy-service";

export const OAUTH_PROVIDERS = ["google", "microsoft", "apple"] as const;
export const OAUTH_COOKIE_PATH = "/api/auth/oauth";
export const OAUTH_STATE_COOKIE_NAME = "licitacheck_oauth_state";
export const OAUTH_CODE_VERIFIER_COOKIE_NAME = "licitacheck_oauth_code_verifier";
export const OAUTH_PROVIDER_COOKIE_NAME = "licitacheck_oauth_provider";
export const OAUTH_INTENT_COOKIE_NAME = "licitacheck_oauth_intent";

export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

export type OAuthIntent = "login" | "register";

export type OAuthStartResult = {
  authorizationUrl: URL;
  state: string;
  codeVerifier?: string;
};

export type OAuthProfile = {
  provider: OAuthProvider;
  providerAccountId: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
  image: string | null;
};

const oauthLogger = logger.child({
  scope: "oauth-service"
});

function isSupportedOAuthProvider(value: string): value is OAuthProvider {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

export function parseOAuthProvider(value: string) {
  if (!isSupportedOAuthProvider(value)) {
    throw new AppError({
      message: "Provedor de login inválido.",
      code: "INVALID_OAUTH_PROVIDER",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return value;
}

export function parseOAuthIntent(value: string | null | undefined): OAuthIntent {
  return value === "register" ? "register" : "login";
}

function isLocalLikeHostname(hostname: string) {
  const normalized = hostname.toLowerCase().trim();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "0.0.0.0" ||
    normalized === "::1"
  );
}

function longestCommonDomainSuffix(a: string, b: string) {
  const aLabels = a.split(".");
  const bLabels = b.split(".");
  const common: string[] = [];
  let i = aLabels.length - 1;
  let j = bLabels.length - 1;

  while (i >= 0 && j >= 0 && aLabels[i] === bLabels[j]) {
    common.unshift(aLabels[i]);
    i -= 1;
    j -= 1;
  }

  return common.join(".");
}

/**
 * Resolve o domínio de cookie para que os cookies de state do OAuth sejam
 * compartilhados entre o site público (www) e o host de autenticação (app).
 * Retorna undefined em localhost ou quando os hosts são iguais, mantendo o
 * cookie host-only nesses casos.
 */
export function resolveOAuthCookieDomain(): string | undefined {
  try {
    const explicitDomain = serverEnv.authCookieDomain?.trim();
    if (explicitDomain) {
      return explicitDomain;
    }

    const publicHost = new URL(serverEnv.APP_BASE_URL).hostname.toLowerCase();
    const authHost = new URL(serverEnv.appAuthBaseUrl).hostname.toLowerCase();

    if (isLocalLikeHostname(publicHost) || isLocalLikeHostname(authHost)) {
      return undefined;
    }

    if (publicHost === authHost) {
      return undefined;
    }

    const sharedSuffix = longestCommonDomainSuffix(publicHost, authHost);

    if (!sharedSuffix || sharedSuffix.split(".").length < 2) {
      return undefined;
    }

    return `.${sharedSuffix}`;
  } catch {
    return undefined;
  }
}

function buildOAuthRedirectUrl(provider: OAuthProvider) {
  return buildAppAuthUrl(`/api/auth/oauth/${provider}/callback`);
}

function decodeApplePrivateKey(value: string) {
  const normalized = value.replace(/\\n/g, "\n").trim();
  const base64Key = normalized.includes("BEGIN PRIVATE KEY")
    ? normalized
        .replace("-----BEGIN PRIVATE KEY-----", "")
        .replace("-----END PRIVATE KEY-----", "")
        .replace(/\s+/g, "")
    : normalized.replace(/\s+/g, "");

  return new Uint8Array(Buffer.from(base64Key, "base64"));
}

function requireProviderConfig(provider: "google"): Google;
function requireProviderConfig(provider: "microsoft"): MicrosoftEntraId;
function requireProviderConfig(provider: "apple"): Apple;
function requireProviderConfig(provider: OAuthProvider) {
  if (provider === "google") {
    if (!serverEnv.GOOGLE_CLIENT_ID || !serverEnv.GOOGLE_CLIENT_SECRET) {
      throw new AppError({
        message: "Login com Google ainda não está configurado.",
        code: "OAUTH_PROVIDER_NOT_CONFIGURED",
        statusCode: 503,
        exposeMessage: true
      });
    }

    return new Google(
      serverEnv.GOOGLE_CLIENT_ID,
      serverEnv.GOOGLE_CLIENT_SECRET,
      buildOAuthRedirectUrl(provider)
    );
  }

  if (provider === "microsoft") {
    if (!serverEnv.MICROSOFT_CLIENT_ID || !serverEnv.MICROSOFT_CLIENT_SECRET) {
      throw new AppError({
        message: "Login com Microsoft ainda não está configurado.",
        code: "OAUTH_PROVIDER_NOT_CONFIGURED",
        statusCode: 503,
        exposeMessage: true
      });
    }

    return new MicrosoftEntraId(
      serverEnv.MICROSOFT_TENANT_ID || "common",
      serverEnv.MICROSOFT_CLIENT_ID,
      serverEnv.MICROSOFT_CLIENT_SECRET,
      buildOAuthRedirectUrl(provider)
    );
  }

  if (
    !serverEnv.APPLE_CLIENT_ID ||
    !serverEnv.APPLE_TEAM_ID ||
    !serverEnv.APPLE_KEY_ID ||
    !serverEnv.APPLE_PRIVATE_KEY
  ) {
    throw new AppError({
      message: "Login com Apple ainda não está configurado.",
      code: "OAUTH_PROVIDER_NOT_CONFIGURED",
      statusCode: 503,
      exposeMessage: true
    });
  }

  return new Apple(
    serverEnv.APPLE_CLIENT_ID,
    serverEnv.APPLE_TEAM_ID,
    serverEnv.APPLE_KEY_ID,
    decodeApplePrivateKey(serverEnv.APPLE_PRIVATE_KEY),
    buildOAuthRedirectUrl(provider)
  );
}

export function createOAuthStart(provider: OAuthProvider): OAuthStartResult {
  const state = generateState();

  if (provider === "apple") {
    const apple = requireProviderConfig("apple");
    const authorizationUrl = apple.createAuthorizationURL(state, ["openid", "email", "name"]);

    return {
      authorizationUrl,
      state
    };
  }

  const codeVerifier = generateCodeVerifier();

  if (provider === "google") {
    const google = requireProviderConfig("google");
    const authorizationUrl = google.createAuthorizationURL(state, codeVerifier, [
      "openid",
      "profile",
      "email"
    ]);

    return {
      authorizationUrl,
      state,
      codeVerifier
    };
  }

  const microsoft = requireProviderConfig("microsoft");
  const authorizationUrl = microsoft.createAuthorizationURL(state, codeVerifier, [
    "openid",
    "profile",
    "email",
    "offline_access"
  ]);

  return {
    authorizationUrl,
    state,
    codeVerifier
  };
}

function readStringClaim(claims: object, key: string) {
  const value = (claims as Record<string, unknown>)[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function readBooleanClaim(claims: object, key: string) {
  const value = (claims as Record<string, unknown>)[key];

  if (typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    return value.trim().toLowerCase() === "true";
  }

  return false;
}

function readAppleName(rawUser: string | null) {
  if (!rawUser) {
    return null;
  }

  try {
    const parsed = JSON.parse(rawUser) as {
      name?: {
        firstName?: string;
        lastName?: string;
      };
    };
    const fullName = [parsed.name?.firstName, parsed.name?.lastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(" ");

    return fullName || null;
  } catch {
    return null;
  }
}

function normalizeProviderEmail(email: string | null) {
  return email ? normalizeEmailAddress(email) : null;
}

function profileFromClaims(input: {
  provider: OAuthProvider;
  claims: object;
  appleUserPayload?: string | null;
}): OAuthProfile {
  const sub = readStringClaim(input.claims, "sub");

  if (!sub) {
    throw new AppError({
      message: "Não foi possível confirmar sua identidade com este provedor.",
      code: "OAUTH_PROFILE_INVALID",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (input.provider === "google") {
    return {
      provider: input.provider,
      providerAccountId: sub,
      email: normalizeProviderEmail(readStringClaim(input.claims, "email")),
      emailVerified: readBooleanClaim(input.claims, "email_verified"),
      name: readStringClaim(input.claims, "name"),
      image: readStringClaim(input.claims, "picture")
    };
  }

  if (input.provider === "microsoft") {
    const oid = readStringClaim(input.claims, "oid");
    const tid = readStringClaim(input.claims, "tid");
    const providerAccountId = oid && tid ? `${tid}:${oid}` : sub;

    return {
      provider: input.provider,
      providerAccountId,
      email: normalizeProviderEmail(
        readStringClaim(input.claims, "email") ??
          readStringClaim(input.claims, "preferred_username") ??
          readStringClaim(input.claims, "upn")
      ),
      emailVerified: true,
      name: readStringClaim(input.claims, "name"),
      image: null
    };
  }

  return {
    provider: input.provider,
    providerAccountId: sub,
    email: normalizeProviderEmail(readStringClaim(input.claims, "email")),
    emailVerified: readBooleanClaim(input.claims, "email_verified"),
    name: readAppleName(input.appleUserPayload ?? null) ?? readStringClaim(input.claims, "name"),
    image: null
  };
}

export async function resolveOAuthCallbackProfile(input: {
  provider: OAuthProvider;
  code: string;
  codeVerifier?: string | null;
  appleUserPayload?: string | null;
}) {
  try {
    if (input.provider === "apple") {
      const apple = requireProviderConfig("apple");
      const tokens = await apple.validateAuthorizationCode(input.code);

      return profileFromClaims({
        provider: input.provider,
        claims: decodeIdToken(tokens.idToken()),
        appleUserPayload: input.appleUserPayload
      });
    }

    if (!input.codeVerifier) {
      throw new AppError({
        message: "Não foi possível concluir o login com este provedor.",
        code: "OAUTH_STATE_INVALID",
        statusCode: 400,
        exposeMessage: true
      });
    }

    const oauthClient =
      input.provider === "google"
        ? requireProviderConfig("google")
        : requireProviderConfig("microsoft");
    const tokens = await oauthClient.validateAuthorizationCode(input.code, input.codeVerifier);

    return profileFromClaims({
      provider: input.provider,
      claims: decodeIdToken(tokens.idToken())
    });
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    oauthLogger.warn("OAuth callback failed before local authentication.", {
      provider: input.provider,
      error
    });

    throw new AppError({
      message: "Não foi possível concluir o login com este provedor.",
      code: "OAUTH_CALLBACK_FAILED",
      statusCode: 400,
      exposeMessage: true
    });
  }
}

function buildFallbackName(profile: OAuthProfile) {
  return profile.name?.trim() || profile.email?.split("@")[0] || "Cliente LicitaCheck";
}

export async function authenticateOAuthProfile(input: {
  profile: OAuthProfile;
  intent: OAuthIntent;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const { profile } = input;
  const now = new Date();
  let createdUser = false;
  let linkedAccount = false;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const existingAccount = await tx.oAuthAccount.findUnique({
        where: {
          provider_providerAccountId: {
            provider: profile.provider,
            providerAccountId: profile.providerAccountId
          }
        },
        include: {
          user: true
        }
      });

      if (existingAccount) {
        const user = existingAccount.user.emailVerifiedAt
          ? existingAccount.user
          : await tx.user.update({
              where: {
                id: existingAccount.userId
              },
              data: {
                emailVerifiedAt: now
              }
            });

        return {
          user
        };
      }

      if (!profile.email) {
        throw new AppError({
          message: "Não foi possível confirmar o e-mail desta conta. Tente outro método de entrada.",
          code: "OAUTH_EMAIL_MISSING",
          statusCode: 400,
          exposeMessage: true
        });
      }

      const existingUsers = await tx.user.findMany({
        where: {
          email: buildInsensitiveEmailFilter(profile.email)
        },
        orderBy: {
          createdAt: "asc"
        },
        take: 2
      });

      if (existingUsers.length > 1) {
        oauthLogger.error("Duplicate e-mail identity detected during OAuth authentication.", {
          provider: profile.provider,
          email: profile.email,
          userIds: existingUsers.map((item) => item.id)
        });

        throw new AppError({
          message:
            "Não foi possível concluir o acesso com este e-mail. Entre em contato com o suporte.",
          code: "EMAIL_IDENTITY_CONFLICT",
          statusCode: 409,
          exposeMessage: true
        });
      }

      const existingUser = existingUsers[0] ?? null;

      if (existingUser) {
        linkedAccount = true;
        const user = await tx.user.update({
          where: {
            id: existingUser.id
          },
          data: {
            email: normalizeEmailAddress(existingUser.email),
            emailVerifiedAt: existingUser.emailVerifiedAt ?? now,
            name: existingUser.name?.trim() || buildFallbackName(profile)
          }
        });

        await tx.oAuthAccount.create({
          data: {
            userId: user.id,
            provider: profile.provider,
            providerAccountId: profile.providerAccountId,
            email: profile.email
          }
        });

        return {
          user
        };
      }

      createdUser = true;
      const user = await tx.user.create({
        data: {
          name: buildFallbackName(profile),
          email: profile.email,
          passwordHash: null,
          role: "CUSTOMER",
          emailVerifiedAt: now
        }
      });

      await tx.oAuthAccount.create({
        data: {
          userId: user.id,
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
          email: profile.email
        }
      });

      return {
        user
      };
    });

    if (await isUserBlocked(result.user.id)) {
      throw new AppError({
        message: "Sua conta está temporariamente bloqueada. Fale com o suporte.",
        code: "USER_BLOCKED",
        statusCode: 403,
        exposeMessage: true
      });
    }

    await ensureUserSubscription(result.user.id, "FREE_TRIAL");

    if (createdUser) {
      await ensureRegistrationConsents({
        userId: result.user.id,
        acceptTerms: true,
        acceptPrivacyPolicy: true,
        source: `oauth:${profile.provider}`,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent
      });
    }

    const session = await createUserSession({
      userId: result.user.id,
      userAgent: input.userAgent,
      ipAddress: input.ipAddress
    });

    oauthLogger.info("OAuth user authenticated.", {
      provider: profile.provider,
      userId: result.user.id,
      createdUser,
      linkedAccount,
      intent: input.intent
    });

    return {
      user: result.user,
      session,
      createdUser,
      linkedAccount
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      oauthLogger.warn("OAuth account linking hit a unique constraint.", {
        provider: profile.provider,
        email: profile.email,
        target: error.meta?.target
      });

      throw new AppError({
        message: "Este e-mail já está cadastrado. Tente entrar novamente.",
        code: "OAUTH_ACCOUNT_CONFLICT",
        statusCode: 409,
        exposeMessage: true
      });
    }

    throw error;
  }
}
