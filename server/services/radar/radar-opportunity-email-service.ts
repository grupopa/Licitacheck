/**
 * Radar Opportunity Email Service — Thin Facade.
 *
 * This file is the public API for the email module.
 * All logic is delegated to focused modules in server/application/radar/email/.
 *
 * @module radar-opportunity-email-service
 */

import { Prisma } from "@prisma/client";
import type { OpportunityEmailDeliveryType } from "@prisma/client";

import { normalizeEmailAddress } from "@/server/auth/email-address";
import { buildUnsubscribeUrl } from "@/server/auth/unsubscribe-token";
import { getEmailIntegrationStatus } from "@/server/config/integrations";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { resolvePublicBiddingIdentity } from "@/server/domain/bidding/resolve-bidding-identity";
import {
  applyRadarPersonalizationToOpportunities,
  resolveRadarPersonalizationContext,
} from "@/server/services/radar/radar-personalization-service";
import { isTerminalRadarOpportunityStatus } from "@/server/services/radar/radar-opportunity-status-service";

// Imports from decomposed modules
import {
  type OpportunityEmailMode,
  type DispatchSummary,
  type ScoredOpportunity,
  type OpportunityEmailDispatchResult,
  type OpportunityEmailDispatchDiagnostics,
  mapDeliveryType,
  normalizeDeliveryMode,
  buildDispatchDiagnostic,
  buildWindow,
  isScheduledWindowDue,
  getSaoPauloDateParts,
  addDays,
} from "@/server/application/radar/email/digest-builder";
import { buildEmailForMode, type RenderedEmail } from "@/server/application/radar/email/email-renderer";
import {
  acquireJobLock,
  finishJobLock,
  buildDedupKey,
  processOpportunityEmailQueue as processQueueInternal,
} from "@/server/application/radar/email/notification-queue";
import {
  selectScoredOpportunitiesForUser,
  filterAlreadyDeliveredItems,
  mapScoredOpportunity,
} from "@/server/application/radar/email/opportunity-matcher";

const opportunityEmailLogger = logger.child({ scope: "radar-opportunity-email-service" });

const defaultMaxUsers = 200;
const defaultQueueBatchSize = 50;

// ─── Recipient Resolution ───────────────────────────────────────────────────

function resolveRecipient(profile: {
  opportunityDigestEmail: string | null;
  user: { email: string };
}): string | null {
  const preferred = normalizeEmailAddress(profile.opportunityDigestEmail ?? "");
  if (isLikelyEmailAddress(preferred)) return preferred;
  const fallback = normalizeEmailAddress(profile.user.email);
  return isLikelyEmailAddress(fallback) ? fallback : null;
}

function isLikelyEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function isNotificationEnabled(profile: { opportunityDigestEnabled?: boolean | null }): boolean {
  return profile.opportunityDigestEnabled !== false;
}

function assertEmailConfiguredForDispatch(): void {
  const status = getEmailIntegrationStatus();
  if (!status.configured) {
    throw new AppError({
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
      message: "Configuração de e-mail ausente.",
      statusCode: 503,
    });
  }
}

function clampInt(value: number | undefined | null, min: number, max: number, fallback: number): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(numeric)));
}

async function recordSkippedDelivery(input: {
  userId: string;
  businessProfileId: string;
  mode: OpportunityEmailMode;
  windowKey: string;
  reason: string;
}): Promise<void> {
  const dedupKey = `${input.userId}:${mapDeliveryType(input.mode)}:${input.windowKey}:SKIPPED:${input.reason}`;
  await prisma.opportunityEmailDelivery
    .upsert({
      where: { dedupKey },
      update: { status: "SKIPPED", skippedReason: input.reason },
      create: {
        userId: input.userId,
        businessProfileId: input.businessProfileId,
        opportunityId: "none",
        deliveryType: mapDeliveryType(input.mode),
        status: "SKIPPED",
        recipientEmail: "",
        score: 0,
        contentHash: `skip:${input.reason}:${input.windowKey}`,
        dedupKey,
        skippedReason: input.reason,
      },
    })
    .catch((error) => {
      opportunityEmailLogger.warn("Failed to record skipped opportunity e-mail.", {
        userId: input.userId,
        mode: input.mode,
        reason: input.reason,
        error,
      });
    });
}

async function logTargetUserSelectionDiagnostics(input: {
  mode: OpportunityEmailMode;
  userId: string;
  windowKey: string;
  force: boolean;
}): Promise<void> {
  const profile = await prisma.userBusinessProfile.findUnique({
    where: { userId: input.userId },
    include: {
      user: { select: { email: true, emailVerifiedAt: true } },
    },
  });

  if (!profile) {
    opportunityEmailLogger.warn("Target user has no business profile.", { userId: input.userId, mode: input.mode });
    return;
  }

  if (!profile.cnpj) {
    opportunityEmailLogger.warn("Target user business profile has no CNPJ.", { userId: input.userId, mode: input.mode });
  }

  if (!profile.user.emailVerifiedAt) {
    opportunityEmailLogger.warn("Target user email not verified.", { userId: input.userId, mode: input.mode });
  }

  if (!isNotificationEnabled(profile)) {
    opportunityEmailLogger.warn("Target user has notifications disabled.", { userId: input.userId, mode: input.mode });
  }
}

// ─── Public API ─────────────────────────────────────────────────────────────

export type {
  OpportunityEmailDispatchResult,
  OpportunityEmailDispatchDiagnostics,
  ScoredOpportunity,
  OpportunityEmailMode,
};

export { processOpportunityEmailQueue } from "@/server/application/radar/email/notification-queue";

export async function dispatchOpportunityEmails(input?: {
  mode?: OpportunityEmailMode;
  userId?: string;
  force?: boolean;
  dryRun?: boolean;
  maxUsers?: number;
  processQueue?: boolean;
}): Promise<OpportunityEmailDispatchResult> {
  const mode = input?.mode ?? "weekly";
  const window = buildWindow(mode);
  const lock =
    input?.dryRun === true
      ? { acquired: true, lockKey: `dry-run:${mode}:${window.key}:${input.userId ?? "all"}` }
      : await acquireJobLock({
          mode,
          windowKey: window.key,
          userId: input?.userId,
          force: input?.force === true,
        });

  if (!lock.acquired) {
    opportunityEmailLogger.info("Opportunity e-mail job skipped by lock.", {
      mode,
      windowKey: window.key,
      reason: lock.reason,
    });
    return {
      mode,
      processedUsers: 0,
      matchedUsers: 0,
      queued: 0,
      sent: 0,
      skipped: 1,
      failed: 0,
      windowKey: window.key,
      diagnostics: input?.userId
        ? buildDispatchDiagnostic("dispatch-failed", "Outro disparo deste cliente já está em execução ou já foi concluído nesta janela.")
        : undefined,
    } satisfies OpportunityEmailDispatchResult;
  }

  opportunityEmailLogger.info("Opportunity e-mail job started.", {
    mode,
    windowKey: window.key,
    dryRun: input?.dryRun === true,
  });

  const jobRunId = input?.dryRun === true ? undefined : lock.jobRunId;
  if (input?.dryRun !== true && !jobRunId) {
    throw new AppError({
      message: "Registro de execução do job de e-mail de oportunidades não foi criado.",
      code: "OPPORTUNITY_EMAIL_JOB_RUN_MISSING",
      statusCode: 500,
      exposeMessage: false,
      details: { mode, windowKey: window.key, userId: input?.userId, lockKey: lock.lockKey },
    });
  }

  try {
    if (input?.dryRun !== true) {
      assertEmailConfiguredForDispatch();
    }

    const summary = await enqueueOpportunityEmailsForMode({
      mode,
      userId: input?.userId,
      force: input?.force === true,
      dryRun: input?.dryRun === true,
      maxUsers: input?.maxUsers,
      window,
    });

    const queueResult =
      input?.dryRun === true || input?.processQueue === false
        ? { sent: 0, failed: 0, skipped: 0 }
        : await processQueueInternal({
            deliveryType: mapDeliveryType(mode),
            maxJobs: defaultQueueBatchSize,
          });

    const result: OpportunityEmailDispatchResult = {
      mode,
      ...summary,
      sent: queueResult.sent,
      failed: summary.failed + queueResult.failed,
      skipped: summary.skipped + queueResult.skipped,
    };

    if (input?.dryRun !== true) {
      await finishJobLock({
        jobRunId: jobRunId as string,
        lockKey: lock.lockKey as string,
        mode,
        windowKey: window.key,
        userId: input?.userId,
        status: "COMPLETED",
        summary: result as unknown as Prisma.InputJsonValue,
      });
    }

    opportunityEmailLogger.info("Opportunity e-mail job finished.", {
      mode,
      windowKey: window.key,
      processedUsers: result.processedUsers,
      matchedUsers: result.matchedUsers,
      queued: result.queued,
      sent: result.sent,
      failed: result.failed,
      skipped: result.skipped,
    });

    return result;
  } catch (error) {
    if (input?.dryRun !== true && jobRunId) {
      await finishJobLock({
        jobRunId: jobRunId as string,
        lockKey: lock.lockKey as string,
        mode,
        windowKey: window.key,
        userId: input?.userId,
        status: "FAILED",
        error,
      }).catch((finishError) => {
        opportunityEmailLogger.error("Failed to finish job lock after error.", { finishError });
      });
    }
    throw error;
  }
}

export async function enqueueOpportunityEmailsForMode(input: {
  mode: OpportunityEmailMode;
  userId?: string;
  force?: boolean;
  dryRun?: boolean;
  maxUsers?: number;
  window: { key: string; startsAt: Date; endsAt: Date };
}): Promise<DispatchSummary> {
  const maxUsers = clampInt(input.maxUsers, 1, 2_000, defaultMaxUsers);
  const targetedRun = Boolean(input.userId);

  if (targetedRun) {
    await logTargetUserSelectionDiagnostics({
      mode: input.mode,
      userId: input.userId as string,
      windowKey: input.window.key,
      force: input.force === true,
    });
  }

  const profiles = await prisma.userBusinessProfile.findMany({
    where: {
      userId: input.userId,
      cnpj: { not: "" },
    },
    include: {
      user: { select: { id: true, name: true, email: true, emailVerifiedAt: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: maxUsers,
  });

  let processedUsers = 0;
  let matchedUsers = 0;
  let queued = 0;
  let failed = 0;
  let skipped = 0;

  for (const profile of profiles) {
    processedUsers += 1;

    if (!profile.user.emailVerifiedAt && !input.force) {
      skipped += 1;
      await recordSkippedDelivery({
        userId: profile.userId,
        businessProfileId: profile.id,
        mode: input.mode,
        windowKey: input.window.key,
        reason: "email-not-verified",
      });
      continue;
    }

    if (!isNotificationEnabled(profile) && !input.force) {
      skipped += 1;
      await recordSkippedDelivery({
        userId: profile.userId,
        businessProfileId: profile.id,
        mode: input.mode,
        windowKey: input.window.key,
        reason: "notification-preference-disabled",
      });
      continue;
    }

    const recipient = resolveRecipient(profile);
    if (!recipient) {
      skipped += 1;
      await recordSkippedDelivery({
        userId: profile.userId,
        businessProfileId: profile.id,
        mode: input.mode,
        windowKey: input.window.key,
        reason: "recipient-missing",
      });
      continue;
    }

    try {
      const selected = await selectScoredOpportunitiesForUser({
        userId: profile.userId,
        mode: input.mode,
        window: input.window,
        allowFallbackSelection: input.force,
      });

      if (selected.items.length === 0) {
        skipped += 1;
        await recordSkippedDelivery({
          userId: profile.userId,
          businessProfileId: profile.id,
          mode: input.mode,
          windowKey: input.window.key,
          reason: "no-qualifying-opportunities",
        });
        continue;
      }

      matchedUsers += 1;

      const dedupItems = await filterAlreadyDeliveredItems({
        userId: profile.userId,
        mode: input.mode,
        windowKey: input.window.key,
        items: selected.items,
      });

      if (dedupItems.length === 0) {
        skipped += 1;
        await recordSkippedDelivery({
          userId: profile.userId,
          businessProfileId: profile.id,
          mode: input.mode,
          windowKey: input.window.key,
          reason: "already-delivered-in-window",
        });
        continue;
      }

      const rendered = buildEmailForMode({
        mode: input.mode,
        recipientName: profile.user.name || "Cliente",
        userId: profile.userId,
        windowKey: input.window.key,
        items: dedupItems,
      });

      const batchDedupKeys = dedupItems.map((item) =>
        buildDedupKey({
          userId: profile.userId,
          mode: input.mode,
          windowKey: input.window.key,
          opportunityId: item.opportunityId,
          contentHash: item.contentHash,
        })
      );

      if (input.dryRun) {
        queued += 1;
        continue;
      }

      await prisma.opportunityEmailDelivery.create({
        data: {
          userId: profile.userId,
          businessProfileId: profile.id,
          opportunityId: dedupItems[0].opportunityId,
          deliveryType: mapDeliveryType(input.mode),
          status: "PENDING",
          recipientEmail: recipient,
          score: dedupItems[0].score,
          contentHash: dedupItems[0].contentHash,
          dedupKey: batchDedupKeys[0],
          metadata: {
            email: rendered,
            items: dedupItems,
            windowKey: input.window.key,
            batchDedupKeys,
          } as Prisma.InputJsonValue,
        },
      });

      queued += 1;
    } catch (error) {
      failed += 1;
      opportunityEmailLogger.error("Failed to enqueue opportunity e-mail.", {
        userId: profile.userId,
        mode: input.mode,
        error,
      });
    }
  }

  return {
    processedUsers,
    matchedUsers,
    queued,
    sent: 0,
    skipped,
    failed,
    windowKey: input.window.key,
  };
}

export async function dispatchWeeklyOpportunityDigests(input?: {
  userId?: string;
  force?: boolean;
  dryRun?: boolean;
  maxUsers?: number;
}): Promise<OpportunityEmailDispatchResult> {
  return dispatchOpportunityEmails({ ...input, mode: "weekly" });
}

export async function sendWeeklyOpportunityDigestForUser(input: {
  userId: string;
  weekKey?: string;
  force?: boolean;
  dryRun?: boolean;
}): Promise<{ sent: boolean; recipient: undefined; itemCount: number; reason: string | undefined }> {
  const result = await dispatchOpportunityEmails({
    userId: input.userId,
    mode: "weekly",
    force: input.force ?? Boolean(input.weekKey),
    dryRun: input.dryRun,
  });

  return {
    sent: result.sent > 0 || (input.dryRun === true && result.queued > 0),
    recipient: undefined,
    itemCount: result.queued || result.sent,
    reason:
      result.queued > 0 || result.sent > 0
        ? undefined
        : result.diagnostics?.code ?? (result.skipped > 0 ? "no-new-opportunities" : "not-sent"),
  };
}

export async function dispatchOpportunityEmailScheduler(input?: {
  mode?: OpportunityEmailMode | "all";
  maxUsers?: number;
  dryRun?: boolean;
}): Promise<{
  immediate: OpportunityEmailDispatchResult;
  daily: OpportunityEmailDispatchResult;
  weekly: OpportunityEmailDispatchResult;
}> {
  const now = new Date();
  const results: Record<string, OpportunityEmailDispatchResult> = {};

  const modes: OpportunityEmailMode[] = !input?.mode || input.mode === "all"
    ? ["immediate", "daily", "weekly"]
    : [input.mode];

  for (const mode of modes) {
    if (!isScheduledWindowDue(mode, now)) {
      opportunityEmailLogger.info("Skipping email mode — not scheduled window.", { mode });
      results[mode] = {
        mode,
        processedUsers: 0,
        matchedUsers: 0,
        queued: 0,
        sent: 0,
        skipped: 0,
        failed: 0,
        windowKey: "",
      };
      continue;
    }

    results[mode] = await dispatchOpportunityEmails({
      mode,
      maxUsers: input?.maxUsers,
      dryRun: input?.dryRun,
    });
  }

  return {
    immediate: results.immediate,
    daily: results.daily,
    weekly: results.weekly,
  };
}

import { selectFallbackDispatchRows } from "@/server/application/radar/email/opportunity-matcher";
import { buildContentHash } from "@/server/shared/hash-utils";

export const opportunityEmailInternals = {
  buildWindow,
  buildDedupKey,
  normalizeDeliveryMode,
  isScheduledWindowDue,
  buildEmailForMode,
  buildContentHash,
  buildDailyDigestEmail: (input: {
    recipientName: string;
    userId: string;
    windowKey: string;
    items: ScoredOpportunity[];
  }) => buildEmailForMode({ ...input, mode: "daily" }),
  buildWeeklyDigestEmail: (input: {
    recipientName: string;
    userId: string;
    windowKey: string;
    items: ScoredOpportunity[];
  }) => buildEmailForMode({ ...input, mode: "weekly" }),
  selectScoredOpportunitiesForUser,
  filterAlreadyDeliveredItems,
  mapScoredOpportunity,
  selectFallbackDispatchRows,
};
