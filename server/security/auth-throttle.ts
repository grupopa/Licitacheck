import { Prisma, SecurityThrottleScope } from "@prisma/client";

import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";

const authThrottleLogger = logger.child({
  scope: "auth-throttle"
});

function isThrottleStorageUnavailable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

const AUTH_MAX_FAILED_ATTEMPTS = 5;
const AUTH_WINDOW_MINUTES = 30;
const AUTH_BASE_LOCK_MINUTES = 15;
const AUTH_MAX_LOCK_MINUTES = 12 * 60;

type ThrottleRecord = {
  failures: number;
  blockedUntil: Date | null;
  lastAttemptAt: Date | null;
};

function normalizeKey(value: string | null | undefined) {
  return value?.trim().toLowerCase() || null;
}

function getWindowStart(now: Date) {
  return new Date(now.getTime() - AUTH_WINDOW_MINUTES * 60 * 1000);
}

function calculateLockoutMinutes(failures: number) {
  const overflow = Math.max(0, failures - AUTH_MAX_FAILED_ATTEMPTS);
  return Math.min(AUTH_BASE_LOCK_MINUTES * 2 ** overflow, AUTH_MAX_LOCK_MINUTES);
}

export function calculateThrottleUpdate(input: {
  existing: ThrottleRecord | null;
  now: Date;
}) {
  const windowStart = getWindowStart(input.now);
  const isWithinWindow =
    input.existing?.lastAttemptAt && input.existing.lastAttemptAt >= windowStart;
  const failures = isWithinWindow ? (input.existing?.failures ?? 0) + 1 : 1;
  const shouldBlock = failures >= AUTH_MAX_FAILED_ATTEMPTS;

  return {
    failures,
    blockedUntil: shouldBlock
      ? new Date(input.now.getTime() + calculateLockoutMinutes(failures) * 60 * 1000)
      : null,
    lastAttemptAt: input.now
  };
}

function buildLoginThrottleKeys(input: { email: string; ipAddress?: string | null }) {
  const emailKey = normalizeKey(input.email);
  const ipKey = normalizeKey(input.ipAddress);

  return [
    emailKey
      ? {
          scope: SecurityThrottleScope.LOGIN_EMAIL,
          key: emailKey
        }
      : null,
    ipKey
      ? {
          scope: SecurityThrottleScope.LOGIN_IP,
          key: ipKey
        }
      : null
  ].filter(Boolean) as Array<{
    scope: SecurityThrottleScope;
    key: string;
  }>;
}

function buildRegisterThrottleKeys(input: { email?: string | null; ipAddress?: string | null }) {
  const emailKey = normalizeKey(input.email);
  const ipKey = normalizeKey(input.ipAddress);
  const keys: Array<{
    scope: SecurityThrottleScope;
    key: string;
  }> = [];

  if (emailKey) {
    keys.push({
      scope: SecurityThrottleScope.REGISTER_IP,
      key: `email:${emailKey}`
    });
  }

  if (ipKey) {
    keys.push({
      scope: SecurityThrottleScope.REGISTER_IP,
      key: `ip:${ipKey}`
    });
  }

  return keys;
}

function buildResendThrottleKeys(input: { email?: string | null; ipAddress?: string | null }) {
  const emailKey = normalizeKey(input.email);
  const ipKey = normalizeKey(input.ipAddress);
  const keys: Array<{
    scope: SecurityThrottleScope;
    key: string;
  }> = [];

  if (emailKey) {
    keys.push({
      scope: SecurityThrottleScope.REGISTER_IP,
      key: `resend:email:${emailKey}`
    });
  }

  if (ipKey) {
    keys.push({
      scope: SecurityThrottleScope.REGISTER_IP,
      key: `resend:ip:${ipKey}`
    });
  }

  return keys;
}

function buildPasswordResetThrottleKeys(input: { email?: string | null; ipAddress?: string | null }) {
  const emailKey = normalizeKey(input.email);
  const ipKey = normalizeKey(input.ipAddress);
  const keys: Array<{
    scope: SecurityThrottleScope;
    key: string;
  }> = [];

  if (emailKey) {
    keys.push({
      scope: SecurityThrottleScope.REGISTER_IP,
      key: `pwd-reset:email:${emailKey}`
    });
  }

  if (ipKey) {
    keys.push({
      scope: SecurityThrottleScope.REGISTER_IP,
      key: `pwd-reset:ip:${ipKey}`
    });
  }

  return keys;
}

async function assertNotBlocked(
  entries: Array<{
    scope: SecurityThrottleScope;
    key: string;
  }>
) {
  if (!entries.length) {
    return;
  }

  const now = new Date();
  const records = await prisma.securityThrottle
    .findMany({
      where: {
        OR: entries.map((entry) => ({
          scope: entry.scope,
          key: entry.key
        }))
      }
    })
    .catch((error) => {
      if (isThrottleStorageUnavailable(error)) {
        authThrottleLogger.warn("Throttle table unavailable while checking auth lockout.", {
          error
        });
        return [];
      }

      throw error;
    });

  const blockedRecord = records
    .filter((record) => record.blockedUntil && record.blockedUntil > now)
    .sort((left, right) => {
      return (right.blockedUntil?.getTime() ?? 0) - (left.blockedUntil?.getTime() ?? 0);
    })[0];

  if (!blockedRecord?.blockedUntil) {
    return;
  }

  throw new AppError({
    message:
      "Muitas tentativas seguidas. Aguarde alguns minutos antes de tentar novamente.",
    code: "AUTH_THROTTLED",
    statusCode: 429
  });
}

async function recordFailure(
  entries: Array<{
    scope: SecurityThrottleScope;
    key: string;
  }>
) {
  const now = new Date();

  for (const entry of entries) {
    const existing = await prisma.securityThrottle
      .findUnique({
        where: {
          scope_key: {
            scope: entry.scope,
            key: entry.key
          }
        }
      })
      .catch((error) => {
        if (isThrottleStorageUnavailable(error)) {
          authThrottleLogger.warn("Throttle table unavailable while reading auth failures.", {
            error
          });
          return null;
        }

        throw error;
      });

    const next = calculateThrottleUpdate({
      existing,
      now
    });

    await prisma.securityThrottle
      .upsert({
        where: {
          scope_key: {
            scope: entry.scope,
            key: entry.key
          }
        },
        update: next,
        create: {
          scope: entry.scope,
          key: entry.key,
          ...next
        }
      })
      .catch((error) => {
        if (isThrottleStorageUnavailable(error)) {
          authThrottleLogger.warn("Throttle table unavailable while recording auth failure.", {
            error
          });
          return null;
        }

        throw error;
      });
  }
}

async function clearThrottle(
  entries: Array<{
    scope: SecurityThrottleScope;
    key: string;
  }>
) {
  if (!entries.length) {
    return;
  }

  await prisma.securityThrottle
    .deleteMany({
      where: {
        OR: entries.map((entry) => ({
          scope: entry.scope,
          key: entry.key
        }))
      }
    })
    .catch((error) => {
      if (isThrottleStorageUnavailable(error)) {
        authThrottleLogger.warn("Throttle table unavailable while clearing auth failures.", {
          error
        });
        return null;
      }

      throw error;
    });
}

export async function assertLoginAttemptAllowed(input: {
  email: string;
  ipAddress?: string | null;
}) {
  await assertNotBlocked(buildLoginThrottleKeys(input));
}

export async function recordFailedLoginAttempt(input: {
  email: string;
  ipAddress?: string | null;
}) {
  await recordFailure(buildLoginThrottleKeys(input));
}

export async function clearLoginThrottle(input: {
  email: string;
  ipAddress?: string | null;
}) {
  await clearThrottle(buildLoginThrottleKeys(input));
}

export async function assertRegistrationAttemptAllowed(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await assertNotBlocked(buildRegisterThrottleKeys(input));
}

export async function recordFailedRegistrationAttempt(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await recordFailure(buildRegisterThrottleKeys(input));
}

export async function clearRegistrationThrottle(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await clearThrottle(buildRegisterThrottleKeys(input));
}

export async function assertVerificationResendAllowed(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await assertNotBlocked(buildResendThrottleKeys(input));
}

export async function recordFailedVerificationResendAttempt(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await recordFailure(buildResendThrottleKeys(input));
}

export async function clearVerificationResendThrottle(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await clearThrottle(buildResendThrottleKeys(input));
}

export async function assertPasswordResetRequestAllowed(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await assertNotBlocked(buildPasswordResetThrottleKeys(input));
}

export async function recordFailedPasswordResetRequestAttempt(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await recordFailure(buildPasswordResetThrottleKeys(input));
}

export async function clearPasswordResetRequestThrottle(input: {
  email?: string | null;
  ipAddress?: string | null;
}) {
  await clearThrottle(buildPasswordResetThrottleKeys(input));
}
