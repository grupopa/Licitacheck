import { createHash, randomBytes } from "crypto";
import { isIP } from "node:net";
import type { User } from "@prisma/client";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { ensureUserSubscription } from "@/server/billing/plan-service";

const authLogger = logger.child({
  scope: "auth-session"
});

export const AUTH_COOKIE_NAME = "licitacheck_session";
const MAX_ACTIVE_SESSIONS_PER_USER = 5;

export type AuthenticatedUser = User & {
  subscription: Awaited<ReturnType<typeof ensureUserSubscription>>;
};

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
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

async function pruneUserSessions(userId: string) {
  await prisma.userSession.deleteMany({
    where: {
      userId,
      expiresAt: {
        lte: new Date()
      }
    }
  });

  const sessionsToDelete = await prisma.userSession.findMany({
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
    await prisma.userSession.deleteMany({
      where: {
        id: {
          in: sessionsToDelete.map((session) => session.id)
        }
      }
    });
  }
}

async function findUserFromToken(token: string | null) {
  if (!token) {
    return null;
  }

  const session = await prisma.userSession.findUnique({
    where: {
      tokenHash: hashSessionToken(token)
    },
    include: {
      user: true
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

  const subscription = await ensureUserSubscription(session.user.id);

  return {
    ...session.user,
    subscription
  } satisfies AuthenticatedUser;
}

export async function createUserSession(input: {
  userId: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const rawToken = randomBytes(32).toString("hex");
  const expiresAt = buildExpiryDate();

  await pruneUserSessions(input.userId);

  await prisma.userSession.create({
    data: {
      userId: input.userId,
      tokenHash: hashSessionToken(rawToken),
      expiresAt,
      userAgent: input.userAgent ?? null,
      ipAddress: input.ipAddress ?? null
    }
  });

  return {
    token: rawToken,
    expiresAt
  };
}

export async function setCurrentSessionCookie(token: string, expiresAt: Date) {
  const cookieStore = await cookies();

  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: serverEnv.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
    priority: "high"
  });
}

export async function clearCurrentSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE_NAME);
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  return findUserFromToken(cookieStore.get(AUTH_COOKIE_NAME)?.value ?? null);
}

export async function getCurrentUserFromRequest(request: Request) {
  return findUserFromToken(getCookieValue(request.headers.get("cookie"), AUTH_COOKIE_NAME));
}

export async function requireCurrentUser() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return user;
}

export async function requireCurrentAdmin() {
  const user = await requireCurrentUser();

  if (user.role !== "ADMIN") {
    redirect("/dashboard");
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

  return user;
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
