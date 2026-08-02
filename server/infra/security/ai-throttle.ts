import { Prisma, SecurityThrottleScope } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

const aiThrottleLogger = logger.child({
  scope: "ai-throttle"
});

const AI_THROTTLE_SCOPE = SecurityThrottleScope.REGISTER_IP;
const AI_RATE_WINDOW_MS = 60 * 1000;
const AI_RATE_USER_MAX_ATTEMPTS = 24;
const AI_RATE_IP_MAX_ATTEMPTS = 80;
const AI_RATE_BASE_BLOCK_MS = 60 * 1000;
const AI_RATE_MAX_BLOCK_MS = 15 * 60 * 1000;

type AiThrottleRecord = {
  failures: number;
  blockedUntil: Date | null;
  lastAttemptAt: Date | null;
};

type AiThrottleEntry = {
  scope: SecurityThrottleScope;
  key: string;
  maxAttempts: number;
};

function isThrottleStorageUnavailable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function normalizeIpAddress(value: string | null | undefined) {
  const normalized = value?.trim();
  if (!normalized) {
    return null;
  }

  if (normalized.length > 120) {
    return normalized.slice(0, 120);
  }

  return normalized;
}

export function resolveRequestIpAddress(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const cloudflareIp = request.headers.get("cf-connecting-ip");
  const direct =
    forwardedFor?.split(",")[0]?.trim() ||
    realIp?.trim() ||
    cloudflareIp?.trim() ||
    null;

  return normalizeIpAddress(direct);
}

function calculateBlockMs(attempts: number, maxAttempts: number) {
  const overflow = Math.max(0, attempts - maxAttempts);
  if (overflow <= 0) {
    return 0;
  }

  return Math.min(AI_RATE_BASE_BLOCK_MS * 2 ** (overflow - 1), AI_RATE_MAX_BLOCK_MS);
}

export function calculateAiThrottleUpdate(input: {
  existing: AiThrottleRecord | null;
  now: Date;
  maxAttempts: number;
}) {
  const isWithinWindow =
    Boolean(input.existing?.lastAttemptAt) &&
    input.now.getTime() - (input.existing?.lastAttemptAt?.getTime() ?? 0) <= AI_RATE_WINDOW_MS;
  const attempts = isWithinWindow ? (input.existing?.failures ?? 0) + 1 : 1;
  const blockMs = calculateBlockMs(attempts, input.maxAttempts);

  return {
    failures: attempts,
    lastAttemptAt: input.now,
    blockedUntil: blockMs > 0 ? new Date(input.now.getTime() + blockMs) : null
  };
}

function buildAiThrottleEntries(input: { userId: string; ipAddress?: string | null }) {
  const entries: AiThrottleEntry[] = [
    {
      scope: AI_THROTTLE_SCOPE,
      key: `ai:user:${input.userId}`,
      maxAttempts: AI_RATE_USER_MAX_ATTEMPTS
    }
  ];

  const normalizedIp = normalizeIpAddress(input.ipAddress);
  if (normalizedIp) {
    entries.push({
      scope: AI_THROTTLE_SCOPE,
      key: `ai:ip:${normalizedIp}`,
      maxAttempts: AI_RATE_IP_MAX_ATTEMPTS
    });
  }

  return entries;
}

function buildRateLimitError(retryAfterSeconds: number) {
  throw new AppError({
    message:
      "Limite temporario de requisicoes de IA atingido. Aguarde alguns segundos e tente novamente.",
    code: "AI_RATE_LIMITED",
    statusCode: 429,
    exposeMessage: true,
    details: {
      retryAfterSeconds
    }
  });
}

export async function assertAiWriteAllowed(input: { userId: string; ipAddress?: string | null }) {
  const entries = buildAiThrottleEntries(input);
  if (entries.length === 0) {
    return;
  }

  const now = new Date();

  const existingRecords = await prisma.securityThrottle
    .findMany({
      where: {
        OR: entries.map((entry) => ({
          scope: entry.scope,
          key: entry.key
        }))
      },
      select: {
        scope: true,
        key: true,
        failures: true,
        blockedUntil: true,
        lastAttemptAt: true
      }
    })
    .catch((error) => {
      if (isThrottleStorageUnavailable(error)) {
        aiThrottleLogger.warn("AI throttle table unavailable while checking limits.", {
          error
        });
        return null;
      }

      throw error;
    });

  if (existingRecords === null) {
    return;
  }

  const currentBlocked = existingRecords
    .filter((record) => record.blockedUntil && record.blockedUntil > now)
    .sort(
      (left, right) => (right.blockedUntil?.getTime() ?? 0) - (left.blockedUntil?.getTime() ?? 0)
    )[0];

  if (currentBlocked?.blockedUntil) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((currentBlocked.blockedUntil.getTime() - now.getTime()) / 1000)
    );
    buildRateLimitError(retryAfterSeconds);
  }

  let newBlockedUntilMs = 0;
  for (const entry of entries) {
    const existing =
      existingRecords.find(
        (record) => record.scope === entry.scope && record.key === entry.key
      ) ?? null;
    const next = calculateAiThrottleUpdate({
      existing,
      now,
      maxAttempts: entry.maxAttempts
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
          aiThrottleLogger.warn("AI throttle table unavailable while tracking attempts.", {
            error
          });
          return null;
        }

        throw error;
      });

    if (next.blockedUntil && next.blockedUntil.getTime() > now.getTime()) {
      newBlockedUntilMs = Math.max(newBlockedUntilMs, next.blockedUntil.getTime());
    }
  }

  if (newBlockedUntilMs > now.getTime()) {
    const retryAfterSeconds = Math.max(1, Math.ceil((newBlockedUntilMs - now.getTime()) / 1000));
    buildRateLimitError(retryAfterSeconds);
  }
}
