/**
 * Notification Queue — Job locks, delivery queue processing, and retries.
 *
 * Extracted from radar-opportunity-email-service.ts (M5D).
 * Manages queue claims, lease recovery, retry backoff, and dedup.
 */

import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";
import { Prisma, type OpportunityEmailDeliveryType } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { sendEmail } from "@/server/notifications/email/email-service";
import { sendOpportunityWhatsAppAlert } from "@/server/services/radar/radar-opportunity-whatsapp-service";

const queueLogger = logger.child({ scope: "radar-notification-queue" });

// ─── Constants ──────────────────────────────────────────────────────────────

const defaultQueueBatchSize = 50;
const deliveryLeaseMs = Math.min(
  Math.max(Number(process.env.OPPORTUNITY_EMAIL_LEASE_MS ?? "900000"), 60_000),
  30 * 60_000
);
const deliveryMaxAttempts = Math.min(
  Math.max(Number(process.env.OPPORTUNITY_EMAIL_MAX_ATTEMPTS ?? process.env.RADAR_DIGEST_EMAIL_MAX_ATTEMPTS ?? "3"), 1),
  8
);
const deliveryRetryDelayMs = Math.min(
  Math.max(
    Number(process.env.OPPORTUNITY_EMAIL_RETRY_DELAY_MS ?? process.env.RADAR_DIGEST_EMAIL_RETRY_DELAY_MS ?? "1500"),
    500
  ),
  60_000
);

type OpportunityEmailMode = "immediate" | "daily" | "weekly";

function mapDeliveryType(mode: OpportunityEmailMode): OpportunityEmailDeliveryType {
  if (mode === "immediate") return "IMMEDIATE";
  if (mode === "daily") return "DAILY";
  return "WEEKLY";
}

function normalizeErrorMessage(value: string) {
  const normalized = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!normalized) return "Falha não identificada durante envio de e-mail.";
  return normalized.length <= 320 ? normalized : `${normalized.slice(0, 319)}...`;
}

function shouldRetryEmailError(error: unknown) {
  if (!(error instanceof AppError)) return true;
  if (error.code === "EMAIL_DELIVERY_NOT_CONFIGURED") return false;
  return (
    error.code === "EMAIL_SMTP_DELIVERY_FAILED" ||
    error.code === "EMAIL_BREVO_DELIVERY_FAILED" ||
    error.statusCode >= 500
  );
}

function buildErrorDetails(error: unknown) {
  if (error instanceof AppError) {
    return { code: error.code, message: normalizeErrorMessage(error.message) };
  }
  if (error instanceof Error) {
    return { code: "OPPORTUNITY_EMAIL_FAILED", message: normalizeErrorMessage(error.message) };
  }
  return { code: "OPPORTUNITY_EMAIL_FAILED", message: "Falha não identificada durante envio de e-mail." };
}

function stableStringify(value: unknown): string {
  if (value == null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    .join(",")}}`;
}

function buildContentHash(value: unknown) {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

function clampInt(value: number | undefined | null, min: number, max: number, fallback: number) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(numeric)));
}

function hasRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ─── Types ──────────────────────────────────────────────────────────────────

type ParsedDeliveryMetadata = {
  email: { subject: string; html: string; text: string };
  items: unknown[];
  windowKey: string;
  batchDedupKeys: string[];
};

function parseDeliveryMetadata(value: Prisma.JsonValue | null): ParsedDeliveryMetadata | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const email = (value as { email?: unknown }).email;
  if (!email || typeof email !== "object" || Array.isArray(email)) return null;
  const payload = email as { subject?: unknown; html?: unknown; text?: unknown };
  if (
    typeof payload.subject !== "string" ||
    typeof payload.html !== "string" ||
    typeof payload.text !== "string"
  ) {
    return null;
  }

  const meta = value as Record<string, unknown>;
  return {
    email: { subject: payload.subject, html: payload.html, text: payload.text },
    items: Array.isArray(meta.items) ? meta.items : [],
    windowKey: typeof meta.windowKey === "string" ? meta.windowKey : "",
    batchDedupKeys: Array.isArray(meta.batchDedupKeys)
      ? (meta.batchDedupKeys as string[])
      : [],
  };
}

// ─── Job Lock ───────────────────────────────────────────────────────────────

export type JobLockResult = {
  acquired: boolean;
  jobRunId?: string;
  lockKey?: string;
  reason?: "already-completed" | "already-running";
};

export async function acquireJobLock(input: {
  mode: OpportunityEmailMode;
  windowKey: string;
  userId?: string;
  force?: boolean;
}): Promise<JobLockResult> {
  const now = new Date();
  const lockedUntil = new Date(now.getTime() + 20 * 60 * 1000);

  if (input.force) {
    const lockKey = `${input.mode}:${input.windowKey}:${input.userId ?? "all"}:forced:${now.getTime()}:${randomUUID()}`;
    const jobRun = await prisma.opportunityEmailJobRun.create({
      data: {
        lockKey,
        userId: input.userId,
        jobType: input.mode,
        windowKey: input.windowKey,
        status: "RUNNING",
        startedAt: now,
        lockedUntil,
      },
      select: { id: true },
    });
    return { acquired: true, jobRunId: jobRun.id, lockKey };
  }

  const lockKey = `${input.mode}:${input.windowKey}:${input.userId ?? "all"}`;
  const existing = await prisma.opportunityEmailJobRun.findUnique({
    where: { lockKey },
    select: { id: true, status: true, lockedUntil: true },
  });

  if (existing?.status === "COMPLETED") {
    return { acquired: false, lockKey, reason: "already-completed" };
  }

  if (existing?.status === "RUNNING" && existing.lockedUntil && existing.lockedUntil.getTime() > now.getTime()) {
    return { acquired: false, lockKey, reason: "already-running" };
  }

  const jobRun = await prisma.opportunityEmailJobRun.upsert({
    where: { lockKey },
    update: { status: "RUNNING", startedAt: now, finishedAt: null, lockedUntil, errorCode: null, errorMessage: null },
    create: {
      lockKey,
      userId: input.userId,
      jobType: input.mode,
      windowKey: input.windowKey,
      status: "RUNNING",
      startedAt: now,
      lockedUntil,
    },
    select: { id: true },
  });

  return { acquired: true, jobRunId: jobRun.id, lockKey };
}

export async function finishJobLock(input: {
  jobRunId: string;
  lockKey: string;
  mode: OpportunityEmailMode;
  windowKey: string;
  userId?: string;
  status: "COMPLETED" | "FAILED";
  summary?: Prisma.InputJsonValue;
  error?: unknown;
}): Promise<void> {
  const errorDetails = input.error ? buildErrorDetails(input.error) : null;
  const result = await prisma.opportunityEmailJobRun.updateMany({
    where: { id: input.jobRunId },
    data: {
      status: input.status,
      finishedAt: new Date(),
      lockedUntil: null,
      summaryJson: input.summary ?? Prisma.JsonNull,
      errorCode: errorDetails?.code ?? null,
      errorMessage: errorDetails?.message ?? null,
    },
  });

  if (result.count === 0) {
    queueLogger.error("Failed to finish opportunity e-mail job run.", {
      jobRunId: input.jobRunId,
      lockKey: input.lockKey,
      reason: "job-run-not-found",
    });
    throw new AppError({
      message: "Registro de execução do job de e-mail de oportunidades não encontrado para finalização.",
      code: "OPPORTUNITY_EMAIL_JOB_RUN_NOT_FOUND",
      statusCode: 500,
      exposeMessage: false,
      details: { jobRunId: input.jobRunId },
    });
  }
}

// ─── Dedup ──────────────────────────────────────────────────────────────────

export function buildDedupKey(input: {
  userId: string;
  mode: OpportunityEmailMode;
  windowKey: string;
  opportunityId: string;
  contentHash: string;
}): string {
  return [
    input.userId,
    mapDeliveryType(input.mode),
    input.windowKey,
    "OPPORTUNITY",
    input.opportunityId,
    input.contentHash,
  ].join(":");
}

// ─── Queue Processing ───────────────────────────────────────────────────────

export async function processOpportunityEmailQueue(input?: {
  deliveryType?: OpportunityEmailDeliveryType;
  maxJobs?: number;
}): Promise<{ sent: number; failed: number; skipped: number }> {
  const maxJobs = clampInt(input?.maxJobs, 1, 200, defaultQueueBatchSize);
  const now = new Date();
  await recoverExpiredProcessingDeliveries(now);
  const jobs = await prisma.opportunityEmailDelivery.findMany({
    where: {
      deliveryType: input?.deliveryType,
      status: { in: ["PENDING", "FAILED"] },
      attemptCount: { lt: deliveryMaxAttempts },
      nextAttemptAt: { lte: now },
    },
    orderBy: [{ nextAttemptAt: "asc" }, { createdAt: "asc" }],
    take: maxJobs,
  });

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const job of jobs) {
    const claimed = await prisma.opportunityEmailDelivery.updateMany({
      where: { id: job.id, status: { in: ["PENDING", "FAILED"] }, attemptCount: job.attemptCount },
      data: { status: "PROCESSING", lastAttemptAt: new Date(), attemptCount: { increment: 1 } },
    });

    if (claimed.count !== 1) {
      skipped += 1;
      continue;
    }

    const metadata = parseDeliveryMetadata(job.metadata);
    try {
      if (!metadata?.email) {
        throw new AppError({
          code: "OPPORTUNITY_EMAIL_PAYLOAD_MISSING",
          message: "Payload do e-mail de oportunidade não encontrado.",
          statusCode: 500,
        });
      }

      queueLogger.info("Sending opportunity e-mail.", {
        deliveryId: job.id, userId: job.userId, type: job.deliveryType,
        opportunityId: job.opportunityId, attempt: job.attemptCount + 1,
      });

      const providerResult = await sendEmail({
        to: job.recipientEmail,
        subject: metadata.email.subject,
        html: metadata.email.html,
        text: metadata.email.text,
      });

      await prisma.opportunityEmailDelivery.update({
        where: { id: job.id },
        data: {
          status: "SENT", sentAt: new Date(), failureReason: null,
          providerResponse: { ...providerResult, deliveredAt: new Date().toISOString() } as Prisma.InputJsonValue,
        },
      });

      if (metadata.batchDedupKeys.length > 0 && (job.deliveryType === "DAILY" || job.deliveryType === "WEEKLY")) {
        await prisma.opportunityEmailDelivery.updateMany({
          where: { id: { not: job.id }, userId: job.userId, deliveryType: job.deliveryType, status: "PENDING", dedupKey: { in: metadata.batchDedupKeys } },
          data: {
            status: "SENT", sentAt: new Date(), failureReason: null,
            providerResponse: { ...providerResult, deliveredAt: new Date().toISOString(), batchPrimaryDeliveryId: job.id } as Prisma.InputJsonValue,
          },
        });
      }

      if (job.businessProfileId && (job.deliveryType === "DAILY" || job.deliveryType === "WEEKLY")) {
        await prisma.userBusinessProfile.update({
          where: { id: job.businessProfileId },
          data: {
            lastDigestAttemptAt: new Date(), lastDigestSentAt: new Date(),
            lastDigestFailureAt: null, lastDigestErrorCode: null, lastDigestErrorMessage: null,
            lastDigestRecipient: job.recipientEmail, lastDigestWeekKey: metadata.windowKey,
            lastDigestItemCount: Array.isArray(metadata.items) ? metadata.items.length : 1,
          },
        });
      }

      if (job.deliveryType === "WEEKLY" && metadata.windowKey) {
        const controlNumbers = Array.isArray(metadata.items)
          ? metadata.items
              .map((item) => (typeof item === "object" && item !== null && "opportunityId" in item ? String((item as { opportunityId?: unknown }).opportunityId ?? "").trim() : ""))
              .filter(Boolean)
          : [job.opportunityId];
        await prisma.radarOpportunityDigestLog.upsert({
          where: { userId_weekKey: { userId: job.userId, weekKey: metadata.windowKey } },
          update: {
            businessProfileId: job.businessProfileId, recipientEmail: job.recipientEmail,
            opportunityControlNumbers: controlNumbers,
            itemCount: Array.isArray(metadata.items) ? metadata.items.length : 1,
            sourceSnapshot: { deliveryId: job.id, deliveryType: job.deliveryType, windowKey: metadata.windowKey, subject: job.subject } as Prisma.InputJsonValue,
            sentAt: new Date(),
          },
          create: {
            userId: job.userId, businessProfileId: job.businessProfileId, weekKey: metadata.windowKey,
            recipientEmail: job.recipientEmail, opportunityControlNumbers: controlNumbers,
            itemCount: Array.isArray(metadata.items) ? metadata.items.length : 1,
            sourceSnapshot: { deliveryId: job.id, deliveryType: job.deliveryType, windowKey: metadata.windowKey, subject: job.subject } as Prisma.InputJsonValue,
          },
        });
      }
      sent += 1;

      // WhatsApp (fire-and-forget)
      const whatsappItems = metadata.items
        .filter(hasRecordValue)
        .map((item) => ({
          title: String(item.title ?? item.subject ?? "Oportunidade"),
          orgao: String(item.orgao ?? item.buyerName ?? ""),
          modalidade: String(item.modalidade ?? item.modality ?? ""),
          valorEstimado: typeof item.valorEstimado === "number" ? item.valorEstimado : (typeof item.estimatedValue === "number" ? item.estimatedValue : null),
          dataAbertura: item.dataAbertura ? String(item.dataAbertura) : (item.openingDate ? String(item.openingDate) : null),
          uf: item.uf ? String(item.uf) : null,
          cidade: item.cidade ? String(item.cidade) : null,
          score: typeof item.score === "number" ? item.score : 0,
        }));

      if (whatsappItems.length > 0) {
        sendOpportunityWhatsAppAlert({
          userId: job.userId, opportunities: whatsappItems,
          mode: job.deliveryType === "IMMEDIATE" ? "immediate" : job.deliveryType === "DAILY" ? "daily" : "weekly",
        }).catch((err) => {
          queueLogger.warn("WhatsApp opportunity alert failed (non-blocking).", { error: err, userId: job.userId });
        });
      }
    } catch (error) {
      const details = buildErrorDetails(error);
      const nextAttemptCount = job.attemptCount + 1;
      const permanent = !shouldRetryEmailError(error) || nextAttemptCount >= deliveryMaxAttempts;
      await prisma.opportunityEmailDelivery.update({
        where: { id: job.id },
        data: {
          status: permanent ? "FAILED" : "PENDING", failureReason: details.message,
          nextAttemptAt: permanent ? new Date("9999-12-31T00:00:00.000Z") : new Date(Date.now() + deliveryRetryDelayMs * 2 ** Math.max(0, nextAttemptCount - 1)),
          providerResponse: { provider: serverEnv.EMAIL_DELIVERY_MODE, errorCode: details.code, retryable: !permanent } as Prisma.InputJsonValue,
        },
      });
      const batchDedupKeys = metadata?.batchDedupKeys ?? [];
      if (permanent && batchDedupKeys.length > 0 && (job.deliveryType === "DAILY" || job.deliveryType === "WEEKLY")) {
        await prisma.opportunityEmailDelivery.updateMany({
          where: { id: { not: job.id }, userId: job.userId, deliveryType: job.deliveryType, status: "PENDING", dedupKey: { in: batchDedupKeys } },
          data: { status: "FAILED", failureReason: details.message, nextAttemptAt: new Date("9999-12-31T00:00:00.000Z") },
        });
      }
      failed += 1;
      queueLogger.error("Opportunity e-mail delivery failed.", {
        deliveryId: job.id, userId: job.userId, type: job.deliveryType,
        opportunityId: job.opportunityId, permanent, error,
      });
    }
  }

  return { sent, failed, skipped };
}

// ─── Lease Recovery ─────────────────────────────────────────────────────────

export async function recoverExpiredProcessingDeliveries(now = new Date()): Promise<void> {
  const expiredBefore = new Date(now.getTime() - deliveryLeaseMs);
  const expired = await prisma.opportunityEmailDelivery.findMany({
    where: { status: "PROCESSING", lastAttemptAt: { lt: expiredBefore } },
    select: { id: true, attemptCount: true },
    take: 200,
  });

  for (const delivery of expired) {
    const permanent = delivery.attemptCount >= deliveryMaxAttempts;
    await prisma.opportunityEmailDelivery.update({
      where: { id: delivery.id },
      data: {
        status: permanent ? "FAILED" : "PENDING",
        nextAttemptAt: permanent ? new Date("9999-12-31T00:00:00.000Z") : now,
        failureReason: permanent
          ? "Entrega ficou presa em processamento e excedeu o limite de tentativas."
          : "Entrega ficou presa em processamento e foi reenfileirada por timeout de lease.",
        providerResponse: { recoveredAt: now.toISOString(), leaseMs: deliveryLeaseMs, retryable: !permanent } as Prisma.InputJsonValue,
      },
    });
  }

  if (expired.length > 0) {
    queueLogger.warn("Recovered expired opportunity e-mail processing leases.", {
      recovered: expired.length, leaseMs: deliveryLeaseMs,
    });
  }
}
