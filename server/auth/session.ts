import { createHash, randomBytes } from "crypto";
import { isIP } from "node:net";
import type { Prisma, User } from "@prisma/client";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { ensureUserSubscription } from "@/server/billing/plan-service";
import { buildPublicSiteUrl } from "@/server/auth/auth-url";
import { DEFAULT_DASHBOARD_PATH } from "@/lib/constants";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { sendEmail } from "@/server/infra/notifications/email/email-service";
import { isUserBlocked } from "@/server/admin/admin-access-service";

const authLogger = logger.child({
  scope: "auth-session"
});

const PRODUCTION_AUTH_COOKIE_NAME = "licitacheck_session";
const DEVELOPMENT_AUTH_COOKIE_NAME = "licitacheck_session_dev";

export const AUTH_COOKIE_NAME =
  serverEnv.NODE_ENV === "production" ? PRODUCTION_AUTH_COOKIE_NAME : DEVELOPMENT_AUTH_COOKIE_NAME;
const useSecureSessionCookie =
  serverEnv.NODE_ENV === "production" && process.env.ALLOW_INSECURE_HTTP !== "true";
const MAX_ACTIVE_SESSIONS_PER_USER = 5;
const ACCOUNT_SESSION_LIST_LIMIT_DEFAULT = 12;
const ACCOUNT_SESSION_LIST_LIMIT_MAX = 30;
const SESSION_ALERT_MAX_FIELD_LENGTH = 512;
const TRIAL_EXPIRED_REDIRECT_PATH = "/pricing?reason=trial-expired";
const ONBOARDING_REDIRECT_PATH = "/onboarding";

export type AuthenticatedUser = User & {
  subscription: Awaited<ReturnType<typeof ensureUserSubscription>>;
};

export type FastAuthenticatedApiUser = Pick<User, "id" | "role">;

export type AccountSessionItem = {
  id: string;
  createdAt: string;
  expiresAt: string;
  userAgent: string | null;
  ipAddress: string | null;
  isCurrent: boolean;
};

function hashSessionToken(token: string) {
  const scopedToken =
    serverEnv.NODE_ENV === "production" ? token : `${serverEnv.NODE_ENV}:local-dev:${token}`;

  return createHash("sha256").update(scopedToken).digest("hex");
}

function buildExpiryDate() {
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + serverEnv.AUTH_SESSION_TTL_DAYS);
  return expiry;
}

function getCookieValue(cookieHeader: string | null, key: string) {
  if (!cookieHeader) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");

    if (rawKey === key) {
      return rawValue.join("=") || null;
    }
  }

  return null;
}

function isLocalHostname(hostname: string) {
  const normalized = hostname.toLowerCase().trim();
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "0.0.0.0";
}

function resolveCookieDomainFromHostname(hostname: string) {
  const normalized = hostname.toLowerCase().trim().replace(/\.+$/, "");

  if (!normalized || isLocalHostname(normalized) || isIP(normalized) !== 0) {
    return undefined;
  }

  const labels = normalized.split(".").filter(Boolean);
  if (labels.length < 2) {
    return undefined;
  }

  // Heurística para domínios como com.br/net.br/org.br.
  const useThreeLabels = labels.length >= 3 && labels.at(-1)!.length === 2 && labels.at(-2)!.length <= 3;
  const registrableDomain = (useThreeLabels ? labels.slice(-3) : labels.slice(-2)).join(".");

  return `.${registrableDomain}`;
}

function normalizeDomainValue(domain: string) {
  const normalized = domain.trim().replace(/\.+$/, "").toLowerCase();
  return normalized.startsWith(".") ? normalized.slice(1) : normalized;
}

function doesHostnameMatchDomain(hostname: string, domain: string) {
  const normalizedHostname = hostname.toLowerCase().trim();
  const normalizedDomain = normalizeDomainValue(domain);

  return (
    normalizedHostname === normalizedDomain ||
    normalizedHostname.endsWith(`.${normalizedDomain}`)
  );
}

async function resolveRequestHostname() {
  const headerStore = await headers();
  const forwardedHost = headerStore.get("x-forwarded-host")?.split(",")[0]?.trim();
  const hostHeader = headerStore.get("host")?.trim();
  const host = forwardedHost || hostHeader;

  if (!host) {
    return null;
  }

  const withoutPort = host.split(":")[0]?.trim();
  return withoutPort ? withoutPort.toLowerCase() : null;
}

async function resolveAuthCookieDomain() {
  const requestHostname = await resolveRequestHostname();
  if (requestHostname && (isLocalHostname(requestHostname) || isIP(requestHostname) !== 0)) {
    return undefined;
  }

  const explicitDomain = serverEnv.authCookieDomain?.trim();
  if (explicitDomain) {
    const normalizedExplicit = normalizeDomainValue(explicitDomain);

    if (!normalizedExplicit || isLocalHostname(normalizedExplicit) || isIP(normalizedExplicit) !== 0) {
      return undefined;
    }

    if (requestHostname && !doesHostnameMatchDomain(requestHostname, normalizedExplicit)) {
      return undefined;
    }

    return explicitDomain;
  }

  if (serverEnv.NODE_ENV !== "production") {
    return undefined;
  }

  try {
    return resolveCookieDomainFromHostname(new URL(serverEnv.appAuthBaseUrl).hostname);
  } catch {
    return undefined;
  }
}

async function pruneUserSessions(userId: string) {
  await prisma.$transaction(async (tx) => {
    // Remove expired sessions first.
    await tx.userSession.deleteMany({
      where: {
        userId,
        expiresAt: {
          lte: new Date()
        }
      }
    });

    // Enforce per-user session cap atomically within the same transaction.
    const sessionsToDelete = await tx.userSession.findMany({
      where: {
        userId
      },
      orderBy: {
        createdAt: "desc"
      },
      skip: MAX_ACTIVE_SESSIONS_PER_USER - 1,
      select: {
        id: true
      }
    });

    if (sessionsToDelete.length > 0) {
      await tx.userSession.deleteMany({
        where: {
          id: {
            in: sessionsToDelete.map((session) => session.id)
          }
        }
      });
    }
  });
}

function trimSessionField(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized ? normalized.slice(0, SESSION_ALERT_MAX_FIELD_LENGTH) : null;
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildSessionFingerprintWhere(input: {
  userAgent: string | null;
  ipAddress: string | null;
}): Prisma.UserSessionWhereInput | null {
  if (input.userAgent && input.ipAddress) {
    return {
      userAgent: input.userAgent,
      ipAddress: input.ipAddress
    };
  }

  if (input.userAgent) {
    return {
      userAgent: input.userAgent
    };
  }

  if (input.ipAddress) {
    return {
      ipAddress: input.ipAddress
    };
  }

  return null;
}

function formatDateTimeLabel(value: Date) {
  return value.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });
}

function isTrialExpired(user: AuthenticatedUser, now = new Date()) {
  return (
    user.role !== "ADMIN" &&
    user.subscription.plan.key === "FREE_TRIAL" &&
    user.subscription.currentPeriodEnd <= now
  );
}

function resolveRequestPathname(request: Request) {
  try {
    return new URL(request.url).pathname;
  } catch {
    return "";
  }
}

function isTrialExpiredApiBypassPath(pathname: string) {
  return pathname === "/api/billing/checkout";
}

async function sendNewSessionAlert(input: {
  userId: string;
  sessionId: string;
  createdAt: Date;
  expiresAt: Date;
  userAgent: string | null;
  ipAddress: string | null;
}) {
  if (!serverEnv.AUTH_NEW_SESSION_ALERT_EMAIL_ENABLED) {
    return;
  }

  const fingerprint = buildSessionFingerprintWhere({
    userAgent: trimSessionField(input.userAgent),
    ipAddress: trimSessionField(input.ipAddress)
  });

  if (!fingerprint) {
    return;
  }

  const lookbackStart = new Date();
  lookbackStart.setDate(
    lookbackStart.getDate() - serverEnv.AUTH_NEW_SESSION_ALERT_LOOKBACK_DAYS
  );

  const knownSession = await prisma.userSession.findFirst({
    where: {
      userId: input.userId,
      id: {
        not: input.sessionId
      },
      createdAt: {
        gte: lookbackStart
      },
      ...fingerprint
    },
    select: {
      id: true
    }
  });

  if (knownSession) {
    return;
  }

  const user = await prisma.user.findUnique({
    where: {
      id: input.userId
    },
    select: {
      id: true,
      name: true,
      email: true,
      emailVerifiedAt: true
    }
  });

  if (!user?.email || !user.emailVerifiedAt) {
    return;
  }

  const accountUrl = buildPublicSiteUrl("/account");
  const createdAtText = formatDateTimeLabel(input.createdAt);
  const expiresAtText = formatDateTimeLabel(input.expiresAt);
  const userAgentLabel = trimSessionField(input.userAgent) ?? "Não informado";
  const ipLabel = trimSessionField(input.ipAddress) ?? "Não informado";

  const safeName = escapeHtml(user.name);
  const safeAccountUrl = escapeHtml(accountUrl);
  const safeCreatedAt = escapeHtml(createdAtText);
  const safeExpiresAt = escapeHtml(expiresAtText);
  const safeUserAgent = escapeHtml(userAgentLabel);
  const safeIp = escapeHtml(ipLabel);

  await sendEmail({
    to: user.email,
    subject: "Novo acesso à sua conta LicitaCheck",
    text: [
      `Olá, ${user.name}.`,
      "",
      "Detectamos um novo acesso à sua conta LicitaCheck.",
      `Data/hora: ${createdAtText}`,
      `IP: ${ipLabel}`,
      `Dispositivo: ${userAgentLabel}`,
      `Sessão válida até: ${expiresAtText}`,
      "",
      "Se foi você, nenhuma ação é necessária.",
      `Se não reconhece este acesso, altere sua senha e encerre sessões em ${accountUrl}.`
    ].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.6">
        <h2 style="margin-bottom:8px">Novo acesso detectado</h2>
        <p>Olá, ${safeName}.</p>
        <p>Detectamos um novo acesso à sua conta LicitaCheck.</p>
        <p><strong>Data/hora:</strong> ${safeCreatedAt}<br/>
        <strong>IP:</strong> ${safeIp}<br/>
        <strong>Dispositivo:</strong> ${safeUserAgent}<br/>
        <strong>Sessão válida até:</strong> ${safeExpiresAt}</p>
        <p>Se foi você, nenhuma ação é necessária.</p>
        <p>Se não reconhece este acesso, altere sua senha e encerre sessões ativas:</p>
        <p><a href="${safeAccountUrl}" style="color:#2563eb">${safeAccountUrl}</a></p>
      </div>
    `
  });

  authLogger.info("Sent new session access alert e-mail.", {
    userId: user.id,
    sessionId: input.sessionId
  });
}

async function findUserFromToken(token: string | null) {
  if (!token) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const session = await prisma.userSession.findUnique({
    where: {
      tokenHash
    },
    include: {
      user: true
    }
  });

  if (!session) {
    authLogger.info("No session found for provided token hash", {
      event: "session_not_found",
      tokenHashPrefix: tokenHash.slice(0, 8),
    });
    return null;
  }

  if (session.expiresAt <= new Date()) {
    authLogger.info("Session expired, deleting", {
      event: "session_expired",
      sessionId: session.id,
      userId: session.userId,
      expiresAt: session.expiresAt.toISOString(),
    });
    
    await prisma.userSession
      .delete({
        where: {
          id: session.id
        }
      })
      .catch(() => undefined);

    return null;
  }

  if (!session.user.emailVerifiedAt) {
    authLogger.info("User email not verified, deleting session", {
      event: "email_not_verified",
      sessionId: session.id,
      userId: session.userId,
    });
    
    await prisma.userSession
      .delete({
        where: {
          id: session.id
        }
      })
      .catch(() => undefined);

    return null;
  }

  if (await isUserBlocked(session.user.id)) {
    authLogger.info("User is blocked, deleting session", {
      event: "user_blocked",
      sessionId: session.id,
      userId: session.userId,
    });
    
    await prisma.userSession
      .delete({
        where: {
          id: session.id
        }
      })
      .catch(() => undefined);

    return null;
  }

  const subscription = await ensureUserSubscription(session.user.id);

  return {
    ...session.user,
    subscription
  } satisfies AuthenticatedUser;
}

async function findFastApiUserFromToken(token: string | null) {
  if (!token) {
    return null;
  }

  const session = await prisma.userSession.findUnique({
    where: {
      tokenHash: hashSessionToken(token)
    },
    select: {
      id: true,
      expiresAt: true,
      user: {
        select: {
          id: true,
          role: true,
          emailVerifiedAt: true,
          subscriptions: {
            orderBy: {
              currentPeriodEnd: "desc"
            },
            take: 1,
            select: {
              currentPeriodEnd: true,
              plan: {
                select: {
                  key: true
                }
              }
            }
          }
        }
      }
    }
  });

  if (!session) {
    return null;
  }

  if (session.expiresAt <= new Date()) {
    await prisma.userSession
      .delete({
        where: {
          id: session.id
        }
      })
      .catch(() => undefined);

    return null;
  }

  if (!session.user.emailVerifiedAt) {
    await prisma.userSession
      .delete({
        where: {
          id: session.id
        }
      })
      .catch(() => undefined);

    return null;
  }

  if (await isUserBlocked(session.user.id)) {
    await prisma.userSession
      .delete({
        where: {
          id: session.id
        }
      })
      .catch(() => undefined);

    return null;
  }

  const latestSubscription = session.user.subscriptions[0] ?? null;
  const trialExpired =
    session.user.role !== "ADMIN" &&
    latestSubscription?.plan.key === "FREE_TRIAL" &&
    latestSubscription.currentPeriodEnd <= new Date();

  return {
    user: {
      id: session.user.id,
      role: session.user.role
    } satisfies FastAuthenticatedApiUser,
    trialExpired
  };
}

export async function createUserSession(input: {
  userId: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const rawToken = randomBytes(32).toString("hex");
  const expiresAt = buildExpiryDate();
  const normalizedUserAgent = trimSessionField(input.userAgent);
  const normalizedIpAddress = trimSessionField(input.ipAddress);

  await pruneUserSessions(input.userId).catch((error) => {
    authLogger.warn("Failed to prune user sessions; proceeding with session creation.", {
      userId: input.userId,
      error
    });
  });

  const createdSession = await prisma.userSession.create({
    data: {
      userId: input.userId,
      tokenHash: hashSessionToken(rawToken),
      expiresAt,
      userAgent: normalizedUserAgent,
      ipAddress: normalizedIpAddress
    },
    select: {
      id: true,
      createdAt: true
    }
  });

  void sendNewSessionAlert({
    userId: input.userId,
    sessionId: createdSession.id,
    createdAt: createdSession.createdAt,
    expiresAt,
    userAgent: normalizedUserAgent,
    ipAddress: normalizedIpAddress
  }).catch((error) => {
    authLogger.warn("Failed to send new session access alert.", {
      userId: input.userId,
      sessionId: createdSession.id,
      error
    });
  });

  return {
    token: rawToken,
    expiresAt
  };
}

export async function setCurrentSessionCookie(token: string, expiresAt: Date) {
  const cookieStore = await cookies();
  const cookieDomain = await resolveAuthCookieDomain();

  if (AUTH_COOKIE_NAME !== PRODUCTION_AUTH_COOKIE_NAME) {
    cookieStore.delete(PRODUCTION_AUTH_COOKIE_NAME);
  }

  // Delete any stale cookies with the same name to prevent dual-cookie issues.
  // This handles the case where the domain changed (e.g. host-only → .licitacheck.com.br).
  try {
    cookieStore.delete(AUTH_COOKIE_NAME);
  } catch {
    // Ignore — some runtimes don't support delete with options.
  }

  authLogger.info("Setting session cookie", {
    event: "session_cookie_set",
    cookieName: AUTH_COOKIE_NAME,
    cookieDomain,
    path: "/",
    expiresAt: expiresAt.toISOString(),
  });

  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureSessionCookie,
    expires: expiresAt,
    path: "/",
    domain: cookieDomain,
    priority: "high"
  });
}

export async function clearCurrentSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE_NAME);

  if (AUTH_COOKIE_NAME !== PRODUCTION_AUTH_COOKIE_NAME) {
    cookieStore.delete(PRODUCTION_AUTH_COOKIE_NAME);
  }
}

export async function getCurrentUser() {
  const headerStore = await headers();
  const cookieHeader = headerStore.get("cookie");
  
  if (!cookieHeader) {
    authLogger.info("Session cookie not found in request", {
      event: "auth_cookie_missing",
      cookieName: AUTH_COOKIE_NAME,
    });
    return null;
  }
  
  const allValues: string[] = [];
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (rawKey === AUTH_COOKIE_NAME) {
      const value = rawValue.join("=") || null;
      if (value) allValues.push(value);
    }
  }
  
  if (allValues.length === 0) {
    authLogger.info("Session cookie not found in request", {
      event: "auth_cookie_missing",
      cookieName: AUTH_COOKIE_NAME,
    });
    return null;
  }
  
  for (const value of allValues) {
    const user = await findUserFromToken(value);
    if (user) return user;
  }
  
  authLogger.info("All session cookie values failed lookup", {
    event: "session_lookup_failed",
    cookieName: AUTH_COOKIE_NAME,
    cookieCount: allValues.length,
  });
  
  return null;
}

export async function getCurrentUserFromRequest(request: Request) {
  const cookieHeader = request.headers.get("cookie");
  const authHeader = request.headers.get("authorization");

  // Check Authorization: Bearer <token> header first (for mobile API)
  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      const user = await findUserFromToken(token);
      if (user) return user;
    }
  }

  if (!cookieHeader) return null;

  const allValues: string[] = [];
  for (const part of cookieHeader.split(";")) {
    const [rawKey, ...rawValue] = part.trim().split("=");
    if (rawKey === AUTH_COOKIE_NAME) {
      const value = rawValue.join("=") || null;
      if (value) allValues.push(value);
    }
  }

  if (allValues.length === 0) return null;

  for (const value of allValues) {
    const user = await findUserFromToken(value);
    if (user) return user;
  }

  return null;
}

export async function requireCurrentUser() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  if (isTrialExpired(user)) {
    redirect(TRIAL_EXPIRED_REDIRECT_PATH);
  }

  return user;
}

export async function isInitialOnboardingRequired(userId: string) {
  const [businessProfile, radarPreference] = await Promise.all([
    prisma.userBusinessProfile.findUnique({
      where: {
        userId
      },
      select: {
        cnpj: true
      }
    }),
    prisma.radarPreference.findUnique({
      where: {
        userId
      },
      select: {
        keywords: true,
        ufs: true,
        modalities: true,
        city: true
      }
    })
  ]);

  const hasBusinessCnpj = Boolean(businessProfile?.cnpj?.trim().length);
  const hasRadarSignals =
    Boolean(radarPreference?.keywords?.trim().length) ||
    (radarPreference?.ufs?.length ?? 0) > 0 ||
    (radarPreference?.modalities?.length ?? 0) > 0 ||
    Boolean(radarPreference?.city?.trim().length);

  return !hasBusinessCnpj || !hasRadarSignals;
}

export async function resolveAuthenticatedAppEntryPath(userId: string) {
  return (await isInitialOnboardingRequired(userId))
    ? ONBOARDING_REDIRECT_PATH
    : DEFAULT_DASHBOARD_PATH;
}

export async function requireCurrentAdmin() {
  const user = await requireCurrentUser();

  if (user.role !== "ADMIN") {
    redirect("/inicio");
  }

  return user;
}

export async function requireCurrentUserForApi(request: Request) {
  const user = await getCurrentUserFromRequest(request);

  if (!user) {
    throw new AppError({
      message: "Sessão inválida ou expirada.",
      code: "UNAUTHORIZED",
      statusCode: 401
    });
  }

  const pathname = resolveRequestPathname(request);
  if (isTrialExpired(user) && !isTrialExpiredApiBypassPath(pathname)) {
    throw new AppError({
      message: "Seu teste gratuito de 7 dias expirou. Escolha um plano para continuar.",
      code: "TRIAL_EXPIRED",
      statusCode: 403,
      exposeMessage: true,
      details: {
        redirectTo: TRIAL_EXPIRED_REDIRECT_PATH
      }
    });
  }

  return user;
}

export async function requireFastCurrentUserForApi(request: Request) {
  // Support both cookie-based auth (web) and Bearer token auth (mobile)
  const authHeader = request.headers.get("authorization");
  let token: string | null = null;

  if (authHeader?.toLowerCase().startsWith("bearer ")) {
    token = authHeader.slice(7).trim() || null;
  }

  if (!token) {
    token = getCookieValue(request.headers.get("cookie"), AUTH_COOKIE_NAME);
  }

  const session = await findFastApiUserFromToken(token);

  if (!session) {
    throw new AppError({
      message: "Sessão inválida ou expirada.",
      code: "UNAUTHORIZED",
      statusCode: 401
    });
  }

  const pathname = resolveRequestPathname(request);
  if (session.trialExpired && !isTrialExpiredApiBypassPath(pathname)) {
    throw new AppError({
      message: "Seu teste gratuito de 7 dias expirou. Escolha um plano para continuar.",
      code: "TRIAL_EXPIRED",
      statusCode: 403,
      exposeMessage: true,
      details: {
        redirectTo: TRIAL_EXPIRED_REDIRECT_PATH
      }
    });
  }

  return session.user;
}

export async function requireCurrentAdminForApi(request: Request) {
  const user = await requireCurrentUserForApi(request);

  if (user.role !== "ADMIN") {
    throw new AppError({
      message: "Acesso administrativo necessário.",
      code: "FORBIDDEN",
      statusCode: 403
    });
  }

  return user;
}

export async function destroySessionFromRequest(request: Request) {
  const cookieHeader = request.headers.get("cookie");
  const token = getCookieValue(cookieHeader, AUTH_COOKIE_NAME);

  if (!token) {
    return;
  }

  await prisma.userSession
    .deleteMany({
      where: {
        tokenHash: hashSessionToken(token)
      }
    })
    .catch((error) => {
      authLogger.warn("Failed to destroy user session.", { error });
    });
}

export function resolveCurrentSessionTokenHashFromRequest(request: Request) {
  const cookieHeader = request.headers.get("cookie");
  const token = getCookieValue(cookieHeader, AUTH_COOKIE_NAME);
  return token ? hashSessionToken(token) : null;
}

function clampInt(value: number | undefined, min: number, max: number, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, Math.trunc(value)));
}

export async function listAccountSessions(input: {
  userId: string;
  request: Request;
  limit?: number;
}): Promise<AccountSessionItem[]> {
  const limit = clampInt(
    input.limit,
    1,
    ACCOUNT_SESSION_LIST_LIMIT_MAX,
    ACCOUNT_SESSION_LIST_LIMIT_DEFAULT
  );
  const now = new Date();
  const currentTokenHash = resolveCurrentSessionTokenHashFromRequest(input.request);

  await prisma.userSession.deleteMany({
    where: {
      userId: input.userId,
      expiresAt: {
        lte: now
      }
    }
  });

  const sessions = await prisma.userSession.findMany({
    where: {
      userId: input.userId
    },
    orderBy: {
      createdAt: "desc"
    },
    take: limit,
    select: {
      id: true,
      createdAt: true,
      expiresAt: true,
      userAgent: true,
      ipAddress: true,
      tokenHash: true
    }
  });

  return sessions.map((session) => ({
    id: session.id,
    createdAt: session.createdAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    userAgent: session.userAgent ?? null,
    ipAddress: session.ipAddress ?? null,
    isCurrent: currentTokenHash != null && session.tokenHash === currentTokenHash
  }));
}

export async function revokeAccountSession(input: {
  userId: string;
  sessionId: string;
  request: Request;
}) {
  const currentTokenHash = resolveCurrentSessionTokenHashFromRequest(input.request);
  const session = await prisma.userSession.findFirst({
    where: {
      id: input.sessionId,
      userId: input.userId
    },
    select: {
      id: true,
      tokenHash: true
    }
  });

  if (!session) {
    throw new AppError({
      message: "Sessão não encontrada para esta conta.",
      code: "SESSION_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  await prisma.userSession.delete({
    where: {
      id: session.id
    }
  });

  return {
    revokedCurrent: currentTokenHash != null && session.tokenHash === currentTokenHash
  };
}

export async function revokeOtherAccountSessions(input: {
  userId: string;
  request: Request;
}) {
  const currentTokenHash = resolveCurrentSessionTokenHashFromRequest(input.request);
  const result = await prisma.userSession.deleteMany({
    where: {
      userId: input.userId,
      ...(currentTokenHash
        ? {
            tokenHash: {
              not: currentTokenHash
            }
          }
        : {})
    }
  });

  return {
    revokedCount: result.count
  };
}

export async function getRequestMetadata() {
  const requestHeaders = await headers();
  const forwardedFor = requestHeaders
    .get("x-forwarded-for")
    ?.split(",")
    .map((value) => value.trim())
    .filter((value) => isIP(value) > 0);
  const xRealIp = requestHeaders.get("x-real-ip")?.trim();
  const fallbackIp = xRealIp && isIP(xRealIp) > 0 ? xRealIp : null;
  const ipAddress = forwardedFor && forwardedFor.length > 0
    ? forwardedFor[forwardedFor.length - 1]
    : fallbackIp;

  return {
    userAgent: requestHeaders.get("user-agent"),
    ipAddress
  };
}
