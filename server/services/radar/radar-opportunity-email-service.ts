import { createHash, randomUUID } from "node:crypto";

import { Prisma, type OpportunityEmailDeliveryType } from "@prisma/client";

import { normalizeEmailAddress } from "@/server/auth/email-address";
import { buildUnsubscribeUrl } from "@/server/auth/unsubscribe-token";
import { getEmailIntegrationStatus } from "@/server/config/integrations";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError, isAppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { sendEmail } from "@/server/notifications/email/email-service";
import { sendOpportunityWhatsAppAlert } from "@/server/services/radar/radar-opportunity-whatsapp-service";
import { resolvePublicBiddingIdentity } from "@/src/lib/bidding/resolve-public-bidding-identity";
import {
  applyRadarPersonalizationToOpportunities,
  resolveRadarPersonalizationContext
} from "@/server/services/radar/radar-personalization-service";
import {
  buildRadarOpportunityDecision,
  type RadarOpportunityDecisionAction
} from "@/server/services/radar/radar-opportunity-fit-service";
import { isTerminalRadarOpportunityStatus } from "@/server/services/radar/radar-opportunity-status-service";

const opportunityEmailLogger = logger.child({
  scope: "radar-opportunity-email-service"
});

const SAO_PAULO_TIME_ZONE = "America/Sao_Paulo";
const immediateThreshold = 0.85;
const digestThreshold = 0.6;
const defaultMaxUsers = 200;
const defaultCandidatePool = 280;
const defaultDailyDigestMaxItems = 10;
const defaultWeeklyDigestMaxItems = 30;
const defaultWeeklyDigestMaxItemsPerDay = 6;
const defaultImmediateMaxItems = 10;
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

function hasRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

type OpportunityEmailMode = "immediate" | "daily" | "weekly";

type CandidateRow = {
  numeroControlePncp: string;
  procurementNumber: string | null;
  publicBiddingLabel: string | null;
  publicBiddingNumber: string | null;
  publicBiddingYear: string | null;
  publicBiddingModality: string | null;
  publicBiddingIdentitySource: string | null;
  publicBiddingIdentityConfidence: string | null;
  pncpControlNumber: string | null;
  objetoCompra: string | null;
  agency: string | null;
  uf: string | null;
  city: string | null;
  modalidadeNome: string | null;
  valorTotalEstimado: number | null;
  dataPublicacaoPncp: Date | null;
  dataAberturaProposta: Date | null;
  dataEncerramentoProposta: Date | null;
  linkProcessoEletronico: string | null;
  linkSistemaOrigem: string | null;
  queryTextNormalized: string | null;
  situacaoNormalized: string | null;
  sourceUpdatedAt: Date | null;
  sourceCapturedAt: Date;
  createdAt: Date;
};

type ScoredOpportunity = {
  opportunityId: string;
  editalId: string | null;
  title: string;
  agency: string;
  location: string;
  modality: string;
  deadline: string | null;
  estimatedValue: number | null;
  summary: string;
  score: number;
  urgency: "HIGH" | "MEDIUM" | "LOW";
  reason: string;
  attentionPoints: string[];
  decisionAction: RadarOpportunityDecisionAction;
  officialUrl: string;
  processUrl: string | null;
  radarUrl: string;
  contentHash: string;
  significantUpdatedAt: string | null;
  sourceUpdatedAt: string | null;
};

type DispatchSummary = {
  processedUsers: number;
  matchedUsers: number;
  queued: number;
  sent: number;
  skipped: number;
  failed: number;
  windowKey: string;
  diagnostics?: OpportunityEmailDispatchDiagnostics;
};

type OpportunitySelectionResult = {
  items: ScoredOpportunity[];
  usedFallbackSelection: boolean;
};

type RankedOpportunityCandidate = {
  entry: {
    candidate: CandidateRow;
    profileFitReasons?: string[] | null;
  };
  decision: ReturnType<typeof buildRadarOpportunityDecision>;
};

export type OpportunityEmailDispatchResult = DispatchSummary & {
  mode: OpportunityEmailMode;
};

export type OpportunityEmailDispatchDiagnostics = {
  code:
    | "business-profile-missing-or-cnpj-empty"
    | "email-not-verified"
    | "notification-preference-disabled"
    | "recipient-missing"
    | "no-qualifying-opportunities"
    | "already-delivered-in-window"
    | "manual-fallback-selection-used"
    | "dispatch-failed"
    | "RADAR_PNCP_RATE_LIMITED"
    | "RADAR_PNCP_UNAVAILABLE";
  message: string;
};

function mapDeliveryType(mode: OpportunityEmailMode): OpportunityEmailDeliveryType {
  if (mode === "immediate") {
    return "IMMEDIATE";
  }

  if (mode === "daily") {
    return "DAILY";
  }

  return "WEEKLY";
}

function normalizeDeliveryMode(value: string | null | undefined): OpportunityEmailMode {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized === "immediate" || normalized === "daily" || normalized === "weekly") {
    return normalized;
  }

  return "weekly";
}

function buildDispatchDiagnostic(
  code: OpportunityEmailDispatchDiagnostics["code"],
  message: string
): OpportunityEmailDispatchDiagnostics {
  return {
    code,
    message
  };
}

function getSaoPauloDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = Number(read("year"));
  const month = Number(read("month"));
  const day = Number(read("day"));
  const hour = Number(read("hour"));
  const minute = Number(read("minute"));
  const weekdayLabel = read("weekday");
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekdayLabel) + 1;

  return {
    year,
    month,
    day,
    hour,
    minute,
    weekday: weekday > 0 ? weekday : 1,
    dateKey: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  };
}

function saoPauloLocalDateTimeToUtc(dateKey: string, hour: number) {
  const utcHour = hour + 3;
  return new Date(`${dateKey}T${String(utcHour).padStart(2, "0")}:00:00.000Z`);
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function buildWindow(mode: OpportunityEmailMode, now = new Date()) {
  const parts = getSaoPauloDateParts(now);
  if (mode === "daily") {
    const start = saoPauloLocalDateTimeToUtc(parts.dateKey, 0);
    return {
      key: parts.dateKey,
      startsAt: start,
      endsAt: addDays(start, 1)
    };
  }

  if (mode === "weekly") {
    const todayStart = saoPauloLocalDateTimeToUtc(parts.dateKey, 0);
    const daysSinceSunday = parts.weekday === 7 ? 0 : parts.weekday;
    const sundayStart = addDays(todayStart, -daysSinceSunday);
    return {
      key: addDays(sundayStart, 1).toISOString().slice(0, 10),
      startsAt: addDays(sundayStart, 1),
      endsAt: addDays(sundayStart, 6)
    };
  }

  return {
    key: `${parts.dateKey}T${String(parts.hour).padStart(2, "0")}`,
    startsAt: new Date(now.getTime() - 60 * 60 * 1000),
    endsAt: now
  };
}

function isScheduledWindowDue(mode: OpportunityEmailMode, now = new Date()) {
  if (mode === "immediate") {
    return true;
  }

  const parts = getSaoPauloDateParts(now);
  if (mode === "daily") {
    return parts.hour >= 7;
  }

  return parts.weekday === 7 && parts.hour >= 18;
}

type JobLockResult =
  | {
      acquired: true;
      lockKey: string;
      jobRunId?: string;
    }
  | {
      acquired: false;
      lockKey: string;
      reason: string;
    };

async function acquireJobLock(input: {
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
        lockedUntil
      },
      select: {
        id: true
      }
    });

    return {
      acquired: true,
      jobRunId: jobRun.id,
      lockKey
    };
  }

  const lockKey = `${input.mode}:${input.windowKey}:${input.userId ?? "all"}`;

  const existing = await prisma.opportunityEmailJobRun.findUnique({
    where: { lockKey },
    select: {
      id: true,
      status: true,
      lockedUntil: true
    }
  });

  if (existing?.status === "COMPLETED") {
    return {
      acquired: false,
      lockKey,
      reason: "already-completed"
    };
  }

  if (
    existing?.status === "RUNNING" &&
    existing.lockedUntil &&
    existing.lockedUntil.getTime() > now.getTime()
  ) {
    return {
      acquired: false,
      lockKey,
      reason: "already-running"
    };
  }

  const jobRun = await prisma.opportunityEmailJobRun.upsert({
    where: { lockKey },
    update: {
      status: "RUNNING",
      startedAt: now,
      finishedAt: null,
      lockedUntil,
      errorCode: null,
      errorMessage: null
    },
    create: {
      lockKey,
      userId: input.userId,
      jobType: input.mode,
      windowKey: input.windowKey,
      status: "RUNNING",
      startedAt: now,
      lockedUntil
    },
    select: {
      id: true
    }
  });

  return {
    acquired: true,
    jobRunId: jobRun.id,
    lockKey
  };
}

async function finishJobLock(input: {
  jobRunId: string;
  lockKey: string;
  mode: OpportunityEmailMode;
  windowKey: string;
  userId?: string;
  status: "COMPLETED" | "FAILED";
  summary?: Prisma.InputJsonValue;
  error?: unknown;
}) {
  const errorDetails = input.error ? buildErrorDetails(input.error) : null;
  const attemptedWhere = {
    id: input.jobRunId
  };

  const result = await prisma.opportunityEmailJobRun.updateMany({
      where: attemptedWhere,
      data: {
        status: input.status,
        finishedAt: new Date(),
        lockedUntil: null,
        summaryJson: input.summary ?? Prisma.JsonNull,
        errorCode: errorDetails?.code ?? null,
        errorMessage: errorDetails?.message ?? null
      }
    });

  if (result.count === 0) {
    const details = {
      jobRunId: input.jobRunId,
      lockKey: input.lockKey,
      mode: input.mode,
      windowKey: input.windowKey,
      userId: input.userId,
      attemptedWhere,
      status: input.status
    };

    opportunityEmailLogger.error("Failed to finish opportunity e-mail job run.", {
      ...details,
      reason: "job-run-not-found"
    });

    throw new AppError({
      message: "Registro de execucao do job de e-mail de oportunidades nao encontrado para finalizacao.",
      code: "OPPORTUNITY_EMAIL_JOB_RUN_NOT_FOUND",
      statusCode: 500,
      exposeMessage: false,
      details
    });
  }
}

function resolveRecipient(profile: {
  opportunityDigestEmail: string | null;
  user: {
    email: string;
  };
}) {
  const preferred = normalizeEmailAddress(profile.opportunityDigestEmail ?? "");
  if (isLikelyEmailAddress(preferred)) {
    return preferred;
  }

  const fallback = normalizeEmailAddress(profile.user.email);
  return isLikelyEmailAddress(fallback) ? fallback : null;
}

function isLikelyEmailAddress(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function shouldSendMode(
  mode: OpportunityEmailMode,
  profile: {
    opportunityDigestEnabled: boolean;
    immediateOpportunityAlertsEnabled: boolean;
    dailyOpportunityDigestEnabled: boolean;
    weeklyOpportunityDigestEnabled: boolean;
  }
) {
  if (mode === "immediate") {
    return profile.immediateOpportunityAlertsEnabled;
  }

  if (mode === "daily") {
    return profile.dailyOpportunityDigestEnabled || profile.opportunityDigestEnabled;
  }

  return profile.weeklyOpportunityDigestEnabled && profile.opportunityDigestEnabled;
}

async function logTargetUserSelectionDiagnostics(input: {
  mode: OpportunityEmailMode;
  userId: string;
  windowKey: string;
  force: boolean;
}) {
  const target = await prisma.user.findUnique({
    where: {
      id: input.userId
    },
    select: {
      id: true,
      email: true,
      emailVerifiedAt: true,
      businessProfile: {
        select: {
          id: true,
          cnpj: true,
          opportunityDigestEnabled: true,
          opportunityDigestEmail: true,
          immediateOpportunityAlertsEnabled: true,
          dailyOpportunityDigestEnabled: true,
          weeklyOpportunityDigestEnabled: true
        }
      }
    }
  });

  if (!target) {
    opportunityEmailLogger.warn("Forced opportunity e-mail target user was not found.", {
      ...input,
      reason: "user-not-found"
    });
    return;
  }

  const profile = target.businessProfile;
  if (!profile) {
    opportunityEmailLogger.warn("Forced opportunity e-mail target user has no business profile.", {
      ...input,
      email: target.email,
      emailVerified: Boolean(target.emailVerifiedAt),
      reason: "business-profile-missing"
    });
    return;
  }

  const modeEnabled = shouldSendMode(input.mode, profile);
  const recipient = resolveRecipient({
    opportunityDigestEmail: profile.opportunityDigestEmail,
    user: {
      email: target.email
    }
  });

  opportunityEmailLogger.info("Forced opportunity e-mail target user diagnostics.", {
    ...input,
    email: target.email,
    emailVerified: Boolean(target.emailVerifiedAt),
    businessProfileId: profile.id,
    hasBusinessProfile: true,
    hasNonEmptyCnpj: (profile.cnpj ?? "").trim().length > 0,
    modeEnabled,
    hasRecipient: Boolean(recipient),
    preferences: {
      opportunityDigestEnabled: profile.opportunityDigestEnabled,
      immediateOpportunityAlertsEnabled: profile.immediateOpportunityAlertsEnabled,
      dailyOpportunityDigestEnabled: profile.dailyOpportunityDigestEnabled,
      weeklyOpportunityDigestEnabled: profile.weeklyOpportunityDigestEnabled
    }
  });
}

export async function dispatchOpportunityEmails(input?: {
  mode?: OpportunityEmailMode;
  userId?: string;
  force?: boolean;
  dryRun?: boolean;
  maxUsers?: number;
  processQueue?: boolean;
}) {
  const mode = input?.mode ?? "weekly";
  const window = buildWindow(mode);
  const lock =
    input?.dryRun === true
      ? {
          acquired: true,
          lockKey: `dry-run:${mode}:${window.key}:${input.userId ?? "all"}`
        } satisfies JobLockResult
      : await acquireJobLock({
          mode,
          windowKey: window.key,
          userId: input?.userId,
          force: input?.force === true
        });

  if (!lock.acquired) {
    opportunityEmailLogger.info("Opportunity e-mail job skipped by lock.", {
      mode,
      windowKey: window.key,
      reason: lock.reason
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
        ? buildDispatchDiagnostic(
            "dispatch-failed",
            "Outro disparo deste cliente já está em execução ou já foi concluído nesta janela."
          )
        : undefined
    } satisfies OpportunityEmailDispatchResult;
  }

  opportunityEmailLogger.info("Opportunity e-mail job started.", {
    mode,
      windowKey: window.key,
      dryRun: input?.dryRun === true
  });

  const jobRunId = input?.dryRun === true ? undefined : lock.jobRunId;
  if (input?.dryRun !== true && !jobRunId) {
    throw new AppError({
      message: "Registro de execucao do job de e-mail de oportunidades nao foi criado.",
      code: "OPPORTUNITY_EMAIL_JOB_RUN_MISSING",
      statusCode: 500,
      exposeMessage: false,
      details: {
        mode,
        windowKey: window.key,
        userId: input?.userId,
        lockKey: lock.lockKey
      }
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
      window
    });

    const queueResult =
      input?.dryRun === true || input?.processQueue === false
        ? { sent: 0, failed: 0, skipped: 0 }
        : await processOpportunityEmailQueue({
            deliveryType: mapDeliveryType(mode),
            maxJobs: defaultQueueBatchSize
          });

    const result = {
      mode,
      ...summary,
      sent: queueResult.sent,
      failed: summary.failed + queueResult.failed,
      skipped: summary.skipped + queueResult.skipped
    } satisfies OpportunityEmailDispatchResult;

    if (input?.dryRun !== true) {
      if (!jobRunId) {
        throw new AppError({
          message: "Registro de execucao do job de e-mail de oportunidades nao foi criado.",
          code: "OPPORTUNITY_EMAIL_JOB_RUN_MISSING",
          statusCode: 500,
          exposeMessage: false,
          details: {
            mode,
            windowKey: window.key,
            userId: input?.userId,
            lockKey: lock.lockKey
          }
        });
      }
      await finishJobLock({
        jobRunId,
        lockKey: lock.lockKey,
        mode,
        windowKey: window.key,
        userId: input?.userId,
        status: "COMPLETED",
        summary: result as unknown as Prisma.InputJsonValue
      });
    }

    opportunityEmailLogger.info("Opportunity e-mail job completed.", result);
    return result;
  } catch (error) {
    if (input?.dryRun !== true && jobRunId) {
      await finishJobLock({
        jobRunId,
        lockKey: lock.lockKey,
        mode,
        windowKey: window.key,
        userId: input?.userId,
        status: "FAILED",
        error
      });
    }
    opportunityEmailLogger.error("Opportunity e-mail job failed.", {
      mode,
      windowKey: window.key,
      error
    });
    if (input?.userId && isAppError(error)) {
      return {
        mode,
        processedUsers: 0,
        matchedUsers: 0,
        queued: 0,
        sent: 0,
        skipped: 0,
        failed: 1,
        windowKey: window.key,
        diagnostics: buildDispatchDiagnostic(
          error.code === "RADAR_PNCP_RATE_LIMITED" ? "RADAR_PNCP_RATE_LIMITED" : "dispatch-failed",
          error.message
        )
      } satisfies OpportunityEmailDispatchResult;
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
  window: {
    key: string;
    startsAt: Date;
    endsAt: Date;
  };
}): Promise<DispatchSummary> {
  const maxUsers = clampInt(input.maxUsers, 1, 2_000, defaultMaxUsers);
  const targetedRun = Boolean(input.userId);
  const debugContext = {
    mode: input.mode,
    windowKey: input.window.key,
    userId: input.userId,
    force: input.force === true,
    dryRun: input.dryRun === true
  };

  if (targetedRun) {
    await logTargetUserSelectionDiagnostics({
      mode: input.mode,
      userId: input.userId as string,
      windowKey: input.window.key,
      force: input.force === true
    });
  }

  const profiles = await prisma.userBusinessProfile.findMany({
    where: {
      userId: input.userId,
      cnpj: {
        not: ""
      }
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          emailVerifiedAt: true
        }
      }
    },
    orderBy: {
      updatedAt: "desc"
    },
    take: maxUsers
  });

  if (targetedRun && profiles.length === 0) {
    opportunityEmailLogger.warn("Forced opportunity e-mail run found no eligible business profile.", {
      ...debugContext,
      filters: {
        userId: input.userId,
        requiresBusinessProfile: true,
        requiresNonEmptyCnpj: true
      },
      reason: "business-profile-missing-or-cnpj-empty"
    });
  }

  let processedUsers = 0;
  let matchedUsers = 0;
  let queued = 0;
  let skipped = 0;
  let failed = 0;
  let diagnostics: OpportunityEmailDispatchDiagnostics | undefined;

  for (const profile of profiles) {
    processedUsers += 1;

    try {
      if (!profile.user.emailVerifiedAt) {
        skipped += 1;
        if (targetedRun && !diagnostics) {
          diagnostics = buildDispatchDiagnostic(
            "email-not-verified",
            "O e-mail da conta ainda não foi verificado. Verifique o endereço antes de disparar o digest."
          );
        }
        opportunityEmailLogger.info("Skipped opportunity e-mail for unverified user.", {
          userId: profile.userId,
          mode: input.mode,
          windowKey: input.window.key,
          force: input.force === true,
          reason: "email-not-verified"
        });
        continue;
      }

      if (!shouldSendMode(input.mode, profile)) {
        skipped += 1;
        if (targetedRun && !diagnostics) {
          diagnostics = buildDispatchDiagnostic(
            "notification-preference-disabled",
            "As notificações de oportunidades estão desativadas nas preferências deste cliente."
          );
        }
        opportunityEmailLogger.info("Skipped opportunity e-mail for disabled preference.", {
          userId: profile.userId,
          mode: input.mode,
          windowKey: input.window.key,
          force: input.force === true,
          reason: "notification-preference-disabled",
          preferences: {
            opportunityDigestEnabled: profile.opportunityDigestEnabled,
            immediateOpportunityAlertsEnabled: profile.immediateOpportunityAlertsEnabled,
            dailyOpportunityDigestEnabled: profile.dailyOpportunityDigestEnabled,
            weeklyOpportunityDigestEnabled: profile.weeklyOpportunityDigestEnabled
          }
        });
        continue;
      }

      const recipient = resolveRecipient(profile);
      if (!recipient) {
        skipped += 1;
        if (targetedRun && !diagnostics) {
          diagnostics = buildDispatchDiagnostic(
            "recipient-missing",
            "Não existe um e-mail de destino válido configurado para este cliente."
          );
        }
        if (!input.dryRun) {
          await recordSkippedDelivery({
            userId: profile.userId,
            businessProfileId: profile.id,
            mode: input.mode,
            windowKey: input.window.key,
            reason: "recipient-missing"
          });
        }
        continue;
      }

      const selection = await selectScoredOpportunitiesForUser({
        userId: profile.userId,
        mode: input.mode,
        window: input.window,
        allowFallbackSelection:
          (targetedRun && input.force === true) ||
          input.mode === "daily" ||
          input.mode === "weekly"
      });
      const items = selection.items;

      if (items.length === 0) {
        skipped += 1;
        if (targetedRun && !diagnostics) {
          diagnostics = buildDispatchDiagnostic(
            "no-qualifying-opportunities",
            "Nenhuma oportunidade atingiu o corte mínimo de aderência para este cliente nesta janela."
          );
        }
        opportunityEmailLogger.info("Skipped empty opportunity digest.", {
          userId: profile.userId,
          mode: input.mode,
          windowKey: input.window.key,
          force: input.force === true,
          reason: "no-qualifying-opportunities"
        });
        continue;
      }

      if (targetedRun && selection.usedFallbackSelection) {
        diagnostics = buildDispatchDiagnostic(
          "manual-fallback-selection-used",
          "O corte normal nao encontrou oportunidades suficientes, entao o sistema enviou uma selecao operacional com os melhores editais disponiveis nesta janela."
        );
      }

      matchedUsers += 1;
      const eligibleItems = await filterAlreadyDeliveredItems({
        userId: profile.userId,
        mode: input.mode,
        windowKey: input.window.key,
        items
      });

      if (eligibleItems.length === 0) {
        skipped += 1;
        if (targetedRun && !diagnostics) {
          diagnostics = buildDispatchDiagnostic(
            "already-delivered-in-window",
            "Este cliente ja recebeu as oportunidades elegiveis desta semana. Aguarde novas oportunidades ou a proxima janela para novo envio."
          );
        }
        opportunityEmailLogger.info("Skipped opportunity e-mail because every item was already delivered.", {
          userId: profile.userId,
          mode: input.mode,
          windowKey: input.window.key
        });
        continue;
      }

      const payload = buildOpportunityEmailPayload({
        mode: input.mode,
        recipientName: profile.user.name,
        userId: profile.userId,
        windowKey: input.window.key,
        items: eligibleItems
      });

      if (input.dryRun) {
        queued += eligibleItems.length;
        continue;
      }

      const batchDedupKeys = eligibleItems.map((item) =>
        buildDedupKey({
          userId: profile.userId,
          mode: input.mode,
          windowKey: input.window.key,
          opportunityId: item.opportunityId,
          contentHash: item.contentHash
        })
      );
      for (const [index, item] of eligibleItems.entries()) {
        const itemPayload =
          input.mode === "immediate"
            ? buildOpportunityEmailPayload({
                mode: input.mode,
                recipientName: profile.user.name,
                userId: profile.userId,
                windowKey: input.window.key,
                items: [item]
              })
            : payload;
        const dedupKey = buildDedupKey({
          userId: profile.userId,
          mode: input.mode,
          windowKey: input.window.key,
          opportunityId: item.opportunityId,
          contentHash: item.contentHash
        });
        await prisma.opportunityEmailDelivery
          .create({
            data: {
              userId: profile.userId,
              businessProfileId: profile.id,
              opportunityId: item.opportunityId,
              editalId: item.editalId,
              deliveryType: mapDeliveryType(input.mode),
              status: "PENDING",
              recipientEmail: recipient,
              score: item.score,
              contentHash: item.contentHash,
              dedupKey,
              subject: itemPayload.subject,
              maxAttempts: deliveryMaxAttempts,
              nextAttemptAt:
                input.mode === "immediate" || index === 0
                  ? new Date()
                  : new Date("9999-12-31T00:00:00.000Z"),
              metadata: {
                windowKey: input.window.key,
                batchDedupKeys,
                shouldSendEmail: input.mode === "immediate" || index === 0,
                item,
                items: eligibleItems,
                email: itemPayload,
                mode: input.mode
              } as Prisma.InputJsonValue
            }
          })
          .then(() => {
            queued += 1;
          })
          .catch((error) => {
            if (isUniqueConstraintError(error)) {
              skipped += 1;
              return;
            }
            throw error;
          });
      }
    } catch (error) {
      failed += 1;
      if (targetedRun && !diagnostics) {
        if (isAppError(error)) {
          diagnostics = buildDispatchDiagnostic(
            error.code === "RADAR_PNCP_RATE_LIMITED"
              ? "RADAR_PNCP_RATE_LIMITED"
              : error.code === "RADAR_PNCP_UNAVAILABLE"
                ? "RADAR_PNCP_UNAVAILABLE"
                : "dispatch-failed",
            error.message
          );
        } else {
          diagnostics = buildDispatchDiagnostic(
            "dispatch-failed",
            "Falha ao montar o digest deste cliente."
          );
        }
      }
      opportunityEmailLogger.error("Failed to enqueue opportunity e-mail for user.", {
        userId: profile.userId,
        mode: input.mode,
        error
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
    diagnostics:
      diagnostics ??
      (targetedRun && profiles.length === 0
        ? buildDispatchDiagnostic(
            "business-profile-missing-or-cnpj-empty",
            "Este cliente ainda não tem perfil empresarial válido com CNPJ preenchido."
          )
        : undefined)
  };
}

async function selectScoredOpportunitiesForUser(input: {
  userId: string;
  mode: OpportunityEmailMode;
  window: {
    startsAt: Date;
    endsAt: Date;
  };
  allowFallbackSelection?: boolean;
}): Promise<OpportunitySelectionResult> {
  const personalizationContext = await resolveRadarPersonalizationContext({
    userId: input.userId
  });

  if (!personalizationContext.fitContext.hasSignals) {
    opportunityEmailLogger.info("No opportunity e-mail candidates selected because user has no personalization signals.", {
      userId: input.userId,
      mode: input.mode,
      windowStart: input.window.startsAt.toISOString(),
      windowEnd: input.window.endsAt.toISOString(),
      reason: "personalization-signals-missing"
    });
    return {
      items: [],
      usedFallbackSelection: false
    };
  }

  const preferredUfs = personalizationContext.fitContext.preferredUfs;
  const windowWhere: Prisma.RadarOpportunityIndexWhereInput =
    input.mode === "daily" || input.mode === "weekly"
      ? {
          OR: [
            {
              dataAberturaProposta: {
                gte: input.window.startsAt,
                lt: input.window.endsAt
              }
            },
            {
              dataEncerramentoProposta: {
                gte: input.window.startsAt,
                lt: input.window.endsAt
              }
            }
          ]
        }
      : {
          OR: [
            {
              createdAt: {
                gte: input.window.startsAt,
                lt: input.window.endsAt
              }
            },
            {
              sourceUpdatedAt: {
                gte: input.window.startsAt,
                lt: input.window.endsAt
              }
            }
          ]
        };
  const where: Prisma.RadarOpportunityIndexWhereInput = {
    ...windowWhere,
    uf: preferredUfs.length > 0 ? { in: preferredUfs } : undefined
  };
  const [rawWindowCount, rows] = await Promise.all([
    prisma.radarOpportunityIndex.count({
      where: windowWhere
    }),
    prisma.radarOpportunityIndex.findMany({
      where,
      select: {
        numeroControlePncp: true,
        procurementNumber: true,
        publicBiddingLabel: true,
        publicBiddingNumber: true,
        publicBiddingYear: true,
        publicBiddingModality: true,
        publicBiddingIdentitySource: true,
        publicBiddingIdentityConfidence: true,
        pncpControlNumber: true,
        objetoCompra: true,
        agency: true,
        uf: true,
        city: true,
        modalidadeNome: true,
        valorTotalEstimado: true,
        dataPublicacaoPncp: true,
        dataAberturaProposta: true,
        dataEncerramentoProposta: true,
        linkProcessoEletronico: true,
        linkSistemaOrigem: true,
        queryTextNormalized: true,
        situacaoNormalized: true,
        sourceUpdatedAt: true,
        sourceCapturedAt: true,
        createdAt: true
      },
      orderBy: [
        {
          dataPublicacaoPncp: "desc"
        },
        {
          dataAberturaProposta: "asc"
        }
      ],
      take: defaultCandidatePool
    })
  ]);

  const threshold = input.mode === "immediate" ? immediateThreshold : digestThreshold;
  const maxItems =
    input.mode === "immediate"
      ? defaultImmediateMaxItems
      : input.mode === "daily"
        ? defaultDailyDigestMaxItems
        : defaultWeeklyDigestMaxItems;

  const nonTerminalRows = rows.filter((row) => !isTerminalRadarOpportunityStatus(row));
  const personalizedRows = applyRadarPersonalizationToOpportunities(
    nonTerminalRows.map((row) => ({
        candidate: row,
        numeroControlePncp: row.numeroControlePncp,
        caseName:
          resolvePublicBiddingIdentity({
            title: row.publicBiddingLabel,
            numeroCompra: row.procurementNumber,
            numeroControlePncp: row.pncpControlNumber ?? row.numeroControlePncp
          }).publicLabel ?? `ID PNCP ${row.numeroControlePncp}`,
        agency: row.agency,
        objectSummary: row.objetoCompra ?? row.queryTextNormalized ?? "",
        modality: row.modalidadeNome,
        uf: row.uf,
        city: row.city,
        openingAt: row.dataAberturaProposta?.toISOString() ?? null,
        estimatedValue: row.valorTotalEstimado ?? null
      })),
    personalizationContext
  );

  const scoredRows = personalizedRows.map((entry) => {
      const decision = buildRadarOpportunityDecision({
        fitScore: entry.profileFitScore ?? null,
        fitReasons: entry.profileFitReasons ?? [],
        aiRelevanceScore: null,
        aiJustification: null,
        historyScore: entry.historySignalScore ?? null,
        historyReasons: entry.historySignalReasons ?? [],
        distanceFromReferenceKm: entry.distanceFromReferenceKm ?? null,
        openingAt: entry.openingAt,
        hasProfileSignals: personalizationContext.fitContext.hasSignals
      });

      return {
        entry,
        decision
      };
    });
  const qualifyingRows = scoredRows.filter(({ decision }) => decision.confidence >= threshold);
  const rankedRows = qualifyingRows
    .sort((left, right) => {
      if (right.decision.confidence !== left.decision.confidence) {
        return right.decision.confidence - left.decision.confidence;
      }

      const leftDeadline = left.entry.candidate.dataEncerramentoProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const rightDeadline = right.entry.candidate.dataEncerramentoProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return leftDeadline - rightDeadline;
    });
  const selectedRows =
    input.mode === "weekly"
      ? selectWeeklyAgendaRows(rankedRows, input.window, maxItems)
      : rankedRows.slice(0, maxItems);
  const fallbackRows = selectFallbackDispatchRows({
    scoredRows,
    maxItems,
    allowFallbackSelection: input.allowFallbackSelection === true
  });
  const effectiveRows = topUpRowsWithFallback({
    selectedRows,
    fallbackRows,
    maxItems
  });
  const usedFallbackSelection = effectiveRows.length > selectedRows.length;

  opportunityEmailLogger.info("Opportunity e-mail candidate selection completed.", {
    userId: input.userId,
    mode: input.mode,
    threshold,
    maxItems,
    windowStart: input.window.startsAt.toISOString(),
    windowEnd: input.window.endsAt.toISOString(),
    preferredUfs,
    rawWindowRows: rawWindowCount,
    rowsAfterUfFilter: rows.length,
    ufFilteredRows: rawWindowCount - rows.length,
    candidateRows: rows.length,
    terminalFilteredRows: rows.length - nonTerminalRows.length,
    nonTerminalRows: nonTerminalRows.length,
    personalizedRows: personalizedRows.length,
    thresholdFilteredRows: scoredRows.length - qualifyingRows.length,
    qualifyingRows: qualifyingRows.length,
    selectedRows: selectedRows.length,
    fallbackRows: fallbackRows.length,
    usedFallbackSelection,
    finalSelectedRows: effectiveRows.length,
    reason:
      effectiveRows.length === 0
        ? "no-opportunities-meet-threshold-or-window"
        : usedFallbackSelection
          ? "manual-fallback-selection"
          : "selected"
  });

  return {
    items: effectiveRows.map(({ entry, decision }) => mapScoredOpportunity(entry.candidate, decision)),
    usedFallbackSelection
  };
}

function topUpRowsWithFallback(input: {
  selectedRows: RankedOpportunityCandidate[];
  fallbackRows: RankedOpportunityCandidate[];
  maxItems: number;
}) {
  if (input.selectedRows.length >= input.maxItems || input.fallbackRows.length === 0) {
    return input.selectedRows.slice(0, input.maxItems);
  }

  const selectedIds = new Set(
    input.selectedRows.map((row) => row.entry.candidate.numeroControlePncp)
  );
  const combined = [...input.selectedRows];

  for (const row of input.fallbackRows) {
    if (combined.length >= input.maxItems) {
      break;
    }

    const id = row.entry.candidate.numeroControlePncp;
    if (selectedIds.has(id)) {
      continue;
    }

    selectedIds.add(id);
    combined.push(row);
  }

  return combined;
}

function selectFallbackDispatchRows(input: {
  scoredRows: RankedOpportunityCandidate[];
  maxItems: number;
  allowFallbackSelection: boolean;
}) {
  if (!input.allowFallbackSelection) {
    return [];
  }

  return input.scoredRows
    .filter(({ decision, entry }) => {
      if (decision.confidence >= digestThreshold) {
        return true;
      }

      const hasFitReasons = Array.isArray(entry.profileFitReasons) && entry.profileFitReasons.length > 0;
      return decision.confidence >= 0.2 || hasFitReasons;
    })
    .sort((left, right) => {
      if (right.decision.confidence !== left.decision.confidence) {
        return right.decision.confidence - left.decision.confidence;
      }

      const leftDeadline = left.entry.candidate.dataEncerramentoProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const rightDeadline = right.entry.candidate.dataEncerramentoProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return leftDeadline - rightDeadline;
    })
    .slice(0, input.maxItems);
}

function selectWeeklyAgendaRows(
  rows: RankedOpportunityCandidate[],
  window: {
    startsAt: Date;
    endsAt: Date;
  },
  maxItems: number
) {
  const selected: RankedOpportunityCandidate[] = [];
  const perDay = new Map<number, number>();

  for (const row of rows) {
    if (selected.length >= maxItems) {
      break;
    }

    const eventDate = resolveOpportunityAgendaDate(row.entry.candidate);
    if (!eventDate || eventDate < window.startsAt || eventDate >= window.endsAt) {
      continue;
    }

    const weekday = getSaoPauloWeekday(eventDate);
    if (weekday < 1 || weekday > 5) {
      continue;
    }

    const dayCount = perDay.get(weekday) ?? 0;
    if (dayCount >= defaultWeeklyDigestMaxItemsPerDay) {
      continue;
    }

    selected.push(row);
    perDay.set(weekday, dayCount + 1);
  }

  return selected;
}

function resolveOpportunityAgendaDate(candidate: CandidateRow) {
  return candidate.dataEncerramentoProposta ?? candidate.dataAberturaProposta;
}

function getSaoPauloWeekday(date: Date) {
  const weekdayLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: SAO_PAULO_TIME_ZONE,
    weekday: "short"
  }).format(date);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(weekdayLabel) + 1;
}

function mapScoredOpportunity(
  candidate: CandidateRow,
  decision: {
    confidence: number;
    action: RadarOpportunityDecisionAction;
    reasons: string[];
  }
): ScoredOpportunity {
  const identity = resolvePublicBiddingIdentity({
    title: candidate.publicBiddingLabel,
    numeroCompra: candidate.procurementNumber,
    numeroControlePncp: candidate.pncpControlNumber ?? candidate.numeroControlePncp
  });
  const title = identity.publicLabel ?? `ID PNCP ${candidate.numeroControlePncp}`;
  const deadline = candidate.dataEncerramentoProposta ?? candidate.dataAberturaProposta;
  const score = Number(decision.confidence.toFixed(2));
  const item = {
    opportunityId: candidate.numeroControlePncp,
    editalId: candidate.procurementNumber,
    title,
    agency: candidate.agency ?? "Orgao nao informado",
    location: [candidate.city, candidate.uf].filter(Boolean).join("/") || "Local nao informado",
    modality: candidate.modalidadeNome ?? "Modalidade nao informada",
    deadline: deadline?.toISOString() ?? null,
    estimatedValue: candidate.valorTotalEstimado ?? null,
    summary: truncateText(candidate.objetoCompra ?? candidate.queryTextNormalized ?? "Objeto nao informado.", 280),
    score,
    urgency: resolveUrgency(score, deadline),
    reason: decision.reasons.find((reason) => reason.trim().length > 0) ?? "Alta aderencia ao perfil cadastrado.",
    attentionPoints: decision.reasons
      .map((reason) => truncateText(reason, 120))
      .filter((reason) => reason.trim().length > 0)
      .slice(0, 2),
    decisionAction: decision.action,
    officialUrl: buildPncpOpportunityUrl(candidate.numeroControlePncp),
    processUrl: candidate.linkProcessoEletronico ?? candidate.linkSistemaOrigem ?? null,
    radarUrl: `${serverEnv.APP_BASE_URL}/radar/detalhe?controle=${encodeURIComponent(candidate.numeroControlePncp)}`,
    significantUpdatedAt: candidate.sourceUpdatedAt?.toISOString() ?? null,
    sourceUpdatedAt: candidate.sourceUpdatedAt?.toISOString() ?? null
  };

  return {
    ...item,
    contentHash: buildMeaningfulOpportunityHash(candidate)
  };
}

function buildMeaningfulOpportunityHash(candidate: CandidateRow) {
  return buildContentHash({
    opportunityId: candidate.numeroControlePncp,
    editalId: candidate.procurementNumber ?? null,
    sourceUpdatedAt: candidate.sourceUpdatedAt?.toISOString() ?? null,
    objetoCompra: normalizeHashText(candidate.objetoCompra ?? candidate.queryTextNormalized ?? ""),
    agency: normalizeHashText(candidate.agency ?? ""),
    modalidadeNome: normalizeHashText(candidate.modalidadeNome ?? ""),
    dataAberturaProposta: candidate.dataAberturaProposta?.toISOString() ?? null,
    dataEncerramentoProposta: candidate.dataEncerramentoProposta?.toISOString() ?? null,
    linkProcessoEletronico: candidate.linkProcessoEletronico ?? null,
    linkSistemaOrigem: candidate.linkSistemaOrigem ?? null
  });
}

function resolveUrgency(score: number, deadline: Date | null): "HIGH" | "MEDIUM" | "LOW" {
  const daysToDeadline = deadline
    ? (deadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    : Number.POSITIVE_INFINITY;
  if (score >= 0.85 || daysToDeadline <= 5) {
    return "HIGH";
  }

  if (score >= 0.72 || daysToDeadline <= 14) {
    return "MEDIUM";
  }

  return "LOW";
}

async function filterAlreadyDeliveredItems(input: {
  userId: string;
  mode: OpportunityEmailMode;
  windowKey: string;
  items: ScoredOpportunity[];
}) {
  const output: ScoredOpportunity[] = [];

  for (const item of input.items) {
    const alreadyDeliveredSameVersion = await prisma.opportunityEmailDelivery.findFirst({
      where: {
        userId: input.userId,
        opportunityId: item.opportunityId,
        deliveryType: mapDeliveryType(input.mode),
        contentHash: item.contentHash,
        status: "SENT"
      },
      select: {
        id: true
      }
    });
    if (alreadyDeliveredSameVersion) {
      continue;
    }

    const dedupKey = buildDedupKey({
      userId: input.userId,
      mode: input.mode,
      windowKey: input.windowKey,
      opportunityId: item.opportunityId,
      contentHash: item.contentHash
    });
    const alreadyQueued = await prisma.opportunityEmailDelivery.findUnique({
      where: {
        dedupKey
      },
      select: {
        id: true
      }
    });
    if (!alreadyQueued) {
      output.push(item);
    }
  }

  return output;
}

function buildDedupKey(input: {
  userId: string;
  mode: OpportunityEmailMode;
  windowKey: string;
  opportunityId: string;
  contentHash: string;
}) {
  return [
    input.userId,
    mapDeliveryType(input.mode),
    input.windowKey,
    "OPPORTUNITY",
    input.opportunityId,
    input.contentHash
  ].join(":");
}

async function recordSkippedDelivery(input: {
  userId: string;
  businessProfileId: string;
  mode: OpportunityEmailMode;
  windowKey: string;
  reason: string;
}) {
  const dedupKey = `${input.userId}:${mapDeliveryType(input.mode)}:${input.windowKey}:SKIPPED:${input.reason}`;
  await prisma.opportunityEmailDelivery
    .upsert({
      where: {
        dedupKey
      },
      update: {
        status: "SKIPPED",
        skippedReason: input.reason
      },
      create: {
        userId: input.userId,
        businessProfileId: input.businessProfileId,
        opportunityId: "none",
        deliveryType: mapDeliveryType(input.mode),
        status: "SKIPPED",
        recipientEmail: "",
        score: 0,
        contentHash: buildContentHash({ reason: input.reason, windowKey: input.windowKey }),
        dedupKey,
        skippedReason: input.reason
      }
    })
    .catch((error) => {
      opportunityEmailLogger.warn("Failed to record skipped opportunity e-mail.", {
        userId: input.userId,
        mode: input.mode,
        reason: input.reason,
        error
      });
    });
}

export async function processOpportunityEmailQueue(input?: {
  deliveryType?: OpportunityEmailDeliveryType;
  maxJobs?: number;
}) {
  const maxJobs = clampInt(input?.maxJobs, 1, 200, defaultQueueBatchSize);
  const now = new Date();
  await recoverExpiredProcessingDeliveries(now);
  const jobs = await prisma.opportunityEmailDelivery.findMany({
    where: {
      deliveryType: input?.deliveryType,
      status: {
        in: ["PENDING", "FAILED"]
      },
      attemptCount: {
        lt: deliveryMaxAttempts
      },
      nextAttemptAt: {
        lte: now
      }
    },
    orderBy: [
      {
        nextAttemptAt: "asc"
      },
      {
        createdAt: "asc"
      }
    ],
    take: maxJobs
  });

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  for (const job of jobs) {
    const claimed = await prisma.opportunityEmailDelivery.updateMany({
      where: {
        id: job.id,
        status: {
          in: ["PENDING", "FAILED"]
        },
        attemptCount: job.attemptCount
      },
      data: {
        status: "PROCESSING",
        lastAttemptAt: new Date(),
        attemptCount: {
          increment: 1
        }
      }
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
          message: "Payload do e-mail de oportunidade nao encontrado.",
          statusCode: 500
        });
      }

      opportunityEmailLogger.info("Sending opportunity e-mail.", {
        deliveryId: job.id,
        userId: job.userId,
        type: job.deliveryType,
        opportunityId: job.opportunityId,
        attempt: job.attemptCount + 1
      });

      const providerResult = await sendEmail({
        to: job.recipientEmail,
        subject: metadata.email.subject,
        html: metadata.email.html,
        text: metadata.email.text
      });

      await prisma.opportunityEmailDelivery.update({
        where: {
          id: job.id
        },
        data: {
          status: "SENT",
          sentAt: new Date(),
          failureReason: null,
          providerResponse: {
            ...providerResult,
            deliveredAt: new Date().toISOString()
          } as Prisma.InputJsonValue
        }
      });
      if (
        metadata.batchDedupKeys.length > 0 &&
        (job.deliveryType === "DAILY" || job.deliveryType === "WEEKLY")
      ) {
        await prisma.opportunityEmailDelivery.updateMany({
          where: {
            id: {
              not: job.id
            },
            userId: job.userId,
            deliveryType: job.deliveryType,
            status: "PENDING",
            dedupKey: {
              in: metadata.batchDedupKeys
            }
          },
          data: {
            status: "SENT",
            sentAt: new Date(),
            failureReason: null,
            providerResponse: {
              ...providerResult,
              deliveredAt: new Date().toISOString(),
              batchPrimaryDeliveryId: job.id
            } as Prisma.InputJsonValue
          }
        });
      }
      if (job.businessProfileId && (job.deliveryType === "DAILY" || job.deliveryType === "WEEKLY")) {
        await prisma.userBusinessProfile.update({
          where: {
            id: job.businessProfileId
          },
          data: {
            lastDigestAttemptAt: new Date(),
            lastDigestSentAt: new Date(),
            lastDigestFailureAt: null,
            lastDigestErrorCode: null,
            lastDigestErrorMessage: null,
            lastDigestRecipient: job.recipientEmail,
            lastDigestWeekKey: metadata.windowKey,
            lastDigestItemCount: Array.isArray(metadata.items) ? metadata.items.length : 1
          }
        });
      }
      if (job.deliveryType === "WEEKLY" && metadata.windowKey) {
        await prisma.radarOpportunityDigestLog.upsert({
          where: {
            userId_weekKey: {
              userId: job.userId,
              weekKey: metadata.windowKey
            }
          },
          update: {
            businessProfileId: job.businessProfileId,
            recipientEmail: job.recipientEmail,
            opportunityControlNumbers: Array.isArray(metadata.items)
              ? metadata.items
                  .map((item) =>
                    typeof item === "object" && item !== null && "opportunityId" in item
                      ? String((item as { opportunityId?: unknown }).opportunityId ?? "").trim()
                      : ""
                  )
                  .filter(Boolean)
              : [job.opportunityId],
            itemCount: Array.isArray(metadata.items) ? metadata.items.length : 1,
            sourceSnapshot: {
              deliveryId: job.id,
              deliveryType: job.deliveryType,
              windowKey: metadata.windowKey,
              subject: job.subject
            } as Prisma.InputJsonValue,
            sentAt: new Date()
          },
          create: {
            userId: job.userId,
            businessProfileId: job.businessProfileId,
            weekKey: metadata.windowKey,
            recipientEmail: job.recipientEmail,
            opportunityControlNumbers: Array.isArray(metadata.items)
              ? metadata.items
                  .map((item) =>
                    typeof item === "object" && item !== null && "opportunityId" in item
                      ? String((item as { opportunityId?: unknown }).opportunityId ?? "").trim()
                      : ""
                  )
                  .filter(Boolean)
              : [job.opportunityId],
            itemCount: Array.isArray(metadata.items) ? metadata.items.length : 1,
            sourceSnapshot: {
              deliveryId: job.id,
              deliveryType: job.deliveryType,
              windowKey: metadata.windowKey,
              subject: job.subject
            } as Prisma.InputJsonValue
          }
        });
      }
      sent += 1;

      // Send WhatsApp notification (fire-and-forget, don't block email flow)
      const legacyMetadata = metadata as typeof metadata & { item?: unknown };
      const whatsappItems = (Array.isArray(metadata.items) ? metadata.items : [legacyMetadata.item])
        .filter(hasRecordValue)
        .map((item) => ({
          title: String(item.title ?? item.subject ?? "Oportunidade"),
          orgao: String(item.orgao ?? item.buyerName ?? ""),
          modalidade: String(item.modalidade ?? item.modality ?? ""),
          valorEstimado: typeof item.valorEstimado === "number" ? item.valorEstimado : (typeof item.estimatedValue === "number" ? item.estimatedValue : null),
          dataAbertura: item.dataAbertura ? String(item.dataAbertura) : (item.openingDate ? String(item.openingDate) : null),
          uf: item.uf ? String(item.uf) : null,
          cidade: item.cidade ? String(item.cidade) : null,
          score: typeof item.score === "number" ? item.score : 0
        }));

      if (whatsappItems.length > 0) {
        sendOpportunityWhatsAppAlert({
          userId: job.userId,
          opportunities: whatsappItems,
          mode: job.deliveryType === "IMMEDIATE" ? "immediate" : job.deliveryType === "DAILY" ? "daily" : "weekly"
        }).catch((err) => {
          opportunityEmailLogger.warn("WhatsApp opportunity alert failed (non-blocking).", { error: err, userId: job.userId });
        });
      }
    } catch (error) {
      const details = buildErrorDetails(error);
      const nextAttemptCount = job.attemptCount + 1;
      const permanent = !shouldRetryEmailError(error) || nextAttemptCount >= deliveryMaxAttempts;
      await prisma.opportunityEmailDelivery.update({
        where: {
          id: job.id
        },
        data: {
          status: permanent ? "FAILED" : "PENDING",
          failureReason: details.message,
          nextAttemptAt: permanent
            ? new Date("9999-12-31T00:00:00.000Z")
            : new Date(Date.now() + deliveryRetryDelayMs * 2 ** Math.max(0, nextAttemptCount - 1)),
          providerResponse: {
            provider: serverEnv.EMAIL_DELIVERY_MODE,
            errorCode: details.code,
            retryable: !permanent
          } as Prisma.InputJsonValue
        }
      });
      const batchDedupKeys = metadata?.batchDedupKeys ?? [];
      if (
        permanent &&
        batchDedupKeys.length > 0 &&
        (job.deliveryType === "DAILY" || job.deliveryType === "WEEKLY")
      ) {
        await prisma.opportunityEmailDelivery.updateMany({
          where: {
            id: {
              not: job.id
            },
            userId: job.userId,
            deliveryType: job.deliveryType,
            status: "PENDING",
            dedupKey: {
              in: batchDedupKeys
            }
          },
          data: {
            status: "FAILED",
            failureReason: details.message,
            nextAttemptAt: new Date("9999-12-31T00:00:00.000Z")
          }
        });
      }
      failed += 1;
      opportunityEmailLogger.error("Opportunity e-mail delivery failed.", {
        deliveryId: job.id,
        userId: job.userId,
        type: job.deliveryType,
        opportunityId: job.opportunityId,
        permanent,
        error
      });
    }
  }

  return {
    sent,
    failed,
    skipped
  };
}

async function recoverExpiredProcessingDeliveries(now = new Date()) {
  const expiredBefore = new Date(now.getTime() - deliveryLeaseMs);
  const expired = await prisma.opportunityEmailDelivery.findMany({
    where: {
      status: "PROCESSING",
      lastAttemptAt: {
        lt: expiredBefore
      }
    },
    select: {
      id: true,
      attemptCount: true
    },
    take: 200
  });

  for (const delivery of expired) {
    const permanent = delivery.attemptCount >= deliveryMaxAttempts;
    await prisma.opportunityEmailDelivery.update({
      where: {
        id: delivery.id
      },
      data: {
        status: permanent ? "FAILED" : "PENDING",
        nextAttemptAt: permanent ? new Date("9999-12-31T00:00:00.000Z") : now,
        failureReason: permanent
          ? "Entrega ficou presa em processamento e excedeu o limite de tentativas."
          : "Entrega ficou presa em processamento e foi reenfileirada por timeout de lease.",
        providerResponse: {
          recoveredAt: now.toISOString(),
          leaseMs: deliveryLeaseMs,
          retryable: !permanent
        } as Prisma.InputJsonValue
      }
    });
  }

  if (expired.length > 0) {
    opportunityEmailLogger.warn("Recovered expired opportunity e-mail processing leases.", {
      recovered: expired.length,
      leaseMs: deliveryLeaseMs
    });
  }
}

export async function dispatchWeeklyOpportunityDigests(input?: {
  userId?: string;
  force?: boolean;
  dryRun?: boolean;
  maxUsers?: number;
}) {
  return dispatchOpportunityEmails({
    ...input,
    mode: "weekly"
  });
}

export async function sendWeeklyOpportunityDigestForUser(input: {
  userId: string;
  weekKey?: string;
  force?: boolean;
  dryRun?: boolean;
}) {
  const result = await dispatchOpportunityEmails({
    userId: input.userId,
    mode: "weekly",
    force: input.force ?? Boolean(input.weekKey),
    dryRun: input.dryRun
  });

  return {
    sent: result.sent > 0 || (input.dryRun === true && result.queued > 0),
    recipient: undefined,
    itemCount: result.queued || result.sent,
    reason:
      result.queued > 0 || result.sent > 0
        ? undefined
        : result.diagnostics?.code ?? (result.skipped > 0 ? "no-new-opportunities" : "not-sent"),
    message: result.diagnostics?.message
  };
}

export async function dispatchOpportunityEmailScheduler(input?: {
  mode?: OpportunityEmailMode | "all";
  dryRun?: boolean;
  maxUsers?: number;
}) {
  const mode = input?.mode ?? "all";
  const modes: OpportunityEmailMode[] =
    mode === "all" ? ["immediate", "daily", "weekly"] : [normalizeDeliveryMode(mode)];
  const results: OpportunityEmailDispatchResult[] = [];

  for (const currentMode of modes) {
    if (!isScheduledWindowDue(currentMode)) {
      const parts = getSaoPauloDateParts();
      opportunityEmailLogger.info("Opportunity e-mail schedule skipped because window is not due.", {
        mode: currentMode,
        localWeekday: parts.weekday,
        localHour: parts.hour
      });
      continue;
    }

    results.push(
      await dispatchOpportunityEmails({
        mode: currentMode,
        dryRun: input?.dryRun,
        maxUsers: input?.maxUsers
      })
    );
  }

  if (mode === "all") {
    const queueResult = input?.dryRun ? { sent: 0, failed: 0, skipped: 0 } : await processOpportunityEmailQueue();
    opportunityEmailLogger.info("Opportunity e-mail queue sweep completed.", queueResult);
  }

  return results;
}

function assertEmailConfiguredForDispatch() {
  const emailStatus = getEmailIntegrationStatus();
  if (!emailStatus.configured) {
    throw new AppError({
      message:
        emailStatus.reason ??
        "Entrega de e-mail nao configurada para envio de oportunidades.",
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
      statusCode: 503,
      exposeMessage: true,
      details: {
        mode: emailStatus.mode ?? "unknown"
      }
    });
  }
}

function shouldRetryEmailError(error: unknown) {
  if (!(error instanceof AppError)) {
    return true;
  }

  if (error.code === "EMAIL_DELIVERY_NOT_CONFIGURED") {
    return false;
  }

  return (
    error.code === "EMAIL_SMTP_DELIVERY_FAILED" ||
    error.code === "EMAIL_BREVO_DELIVERY_FAILED" ||
    error.statusCode >= 500
  );
}

function buildErrorDetails(error: unknown) {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: normalizeErrorMessage(error.message)
    };
  }

  if (error instanceof Error) {
    return {
      code: "OPPORTUNITY_EMAIL_FAILED",
      message: normalizeErrorMessage(error.message)
    };
  }

  return {
    code: "OPPORTUNITY_EMAIL_FAILED",
    message: "Falha nao identificada durante envio de e-mail."
  };
}

function normalizeErrorMessage(value: string) {
  const normalized = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!normalized) {
    return "Falha nao identificada durante envio de e-mail.";
  }

  return normalized.length <= 320 ? normalized : `${normalized.slice(0, 319)}...`;
}

function parseDeliveryMetadata(value: Prisma.JsonValue | null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  const email = (value as { email?: unknown }).email;
  if (!email || typeof email !== "object" || Array.isArray(email)) {
    return null;
  }

  const payload = email as {
    subject?: unknown;
    html?: unknown;
    text?: unknown;
  };

  if (
    typeof payload.subject !== "string" ||
    typeof payload.html !== "string" ||
    typeof payload.text !== "string"
  ) {
    return null;
  }

  return {
    email: {
      subject: payload.subject,
      html: payload.html,
      text: payload.text
    },
    windowKey:
      typeof (value as { windowKey?: unknown }).windowKey === "string"
        ? (value as { windowKey: string }).windowKey
        : null,
    batchDedupKeys: Array.isArray((value as { batchDedupKeys?: unknown }).batchDedupKeys)
      ? (value as { batchDedupKeys: unknown[] }).batchDedupKeys
          .map((item) => String(item ?? "").trim())
          .filter(Boolean)
      : [],
    shouldSendEmail:
      typeof (value as { shouldSendEmail?: unknown }).shouldSendEmail === "boolean"
        ? (value as { shouldSendEmail: boolean }).shouldSendEmail
        : true,
    items: Array.isArray((value as { items?: unknown }).items)
      ? ((value as { items: unknown[] }).items)
      : null
  };
}

function buildOpportunityEmailPayload(input: {
  mode: OpportunityEmailMode;
  recipientName: string;
  userId: string;
  windowKey: string;
  items: ScoredOpportunity[];
}) {
  if (input.mode === "immediate") {
    return buildImmediateEmail(input);
  }

  if (input.mode === "daily") {
    return buildDailyDigestEmail(input);
  }

  return buildWeeklyDigestEmail(input);
}

function buildImmediateEmail(input: {
  recipientName: string;
  userId: string;
  items: ScoredOpportunity[];
}) {
  const item = input.items[0];
  const safeName = escapeHtml(firstName(input.recipientName));
  const scorePercent = Math.round(Math.max(0, Math.min(1, item.score)) * 100);
  // Subject options (pick one):
  // A) `Oportunidade prioritária identificada — ${scorePercent}% de aderência ao seu perfil`
  // B) `${item.agency}: edital prioritário no seu radar`
  // C) `Atenção: licitação com ${scorePercent}% de aderência aguarda sua avaliação`
  // D) `Nova oportunidade prioritária — verifique antes que o prazo feche`
  // E) `LicitaCheck detectou um edital relevante para você (${scorePercent}% de aderência)`
  const subject = `Oportunidade prioritária identificada — ${scorePercent}% de aderência ao seu perfil`;
  const preheader = `Confira os detalhes e decida antes que o prazo feche. Aderência: ${scorePercent}%.`;
  const html = buildShellHtml(`
    <h1 style="margin:0 0 14px;color:#0f172a;font-size:20px;font-weight:700;line-height:1.3;">Oportunidade prioritária identificada</h1>
    <p style="margin:0 0 12px;color:#334155;">Olá, ${safeName}.</p>
    <p style="margin:0 0 18px;color:#334155;">Identificamos um edital com aderência relevante ao perfil configurado na sua conta. Avalie agora — prazos mudam rápido.</p>
    ${renderDigestOpportunityCard(item)}
    ${renderPreferencesFootnote(input.userId, "all")}
  `, preheader);
  const text = [
    "Oportunidade prioritaria identificada",
    "",
    `Ola, ${firstName(input.recipientName)}.`,
    "Identificamos um edital com aderencia relevante ao perfil configurado na sua conta.",
    "",
    `${item.title}`,
    `Orgao: ${item.agency}`,
    `Objeto: ${item.summary}`,
    `Score de aderencia: ${formatScore(item.score)}`,
    `Prazo: ${formatDatePtBr(item.deadline)}`,
    `Modalidade: ${item.modality}`,
    `Por que importa: ${item.reason}`,
    `Ver analise completa: ${item.radarUrl}`,
    "",
    `Preferencias de notificacao: ${buildAccountPreferencesUrl()}`,
    `Cancelar recebimento: ${buildUnsubscribeUrl({ userId: input.userId, mode: "all" })}`
  ].join("\n");

  return {
    subject,
    html,
    text
  };
}

function buildDailyDigestEmail(input: {
  recipientName: string;
  userId: string;
  windowKey: string;
  items: ScoredOpportunity[];
}) {
  const safeName = escapeHtml(firstName(input.recipientName));
  const summary = summarizeDigestItems(input.items);
  const topCount = summary.prioritized > 0 ? summary.prioritized : summary.total;
  // Subject options (pick one):
  // A) `${topCount} oportunidade${topCount !== 1 ? "s" : ""} no radar hoje — ${formatDatePtBr(input.windowKey)}`
  // B) `Radar hoje (${formatDatePtBr(input.windowKey)}): ${summary.prioritized} prioritária${summary.prioritized !== 1 ? "s" : ""}`
  // C) `LicitaCheck: confira as licitações com prazo hoje`
  // D) `Alerta diário — ${summary.total} oportunidade${summary.total !== 1 ? "s" : ""} merecem sua atenção hoje`
  // E) `Sua agenda de hoje no LicitaCheck — não deixe passar o prazo`
  const subject = `LicitaCheck | Lembrete de hoje — ${topCount} oportunidade${topCount !== 1 ? "s" : ""} no radar (${formatDatePtBr(input.windowKey)})`;
  const preheaderParts: string[] = [];
  if (summary.prioritized > 0) preheaderParts.push(`${summary.prioritized} prioritária${summary.prioritized !== 1 ? "s" : ""}`);
  if (summary.attention > 0) preheaderParts.push(`${summary.attention} em análise`);
  const preheader = `${preheaderParts.join(" · ")}${preheaderParts.length > 0 ? " — " : ""}Acesse o painel antes do início das sessões.`;
  const html = buildShellHtml(`
    <h1 style="margin:0 0 14px;color:#0f172a;font-size:20px;font-weight:700;line-height:1.3;">Radar de hoje — ${escapeHtml(formatDatePtBr(input.windowKey))}</h1>
    <p style="margin:0 0 10px;color:#334155;">Olá, ${safeName}.</p>
    <p style="margin:0 0 18px;color:#334155;">Estas são as oportunidades com data-chave hoje. Priorize as que fazem sentido, confira os documentos críticos e deixe a decisão encaminhada antes do início das sessões.</p>
    ${renderDigestSummaryBox(summary)}
    ${input.items.map((item) => renderDigestOpportunityCard(item)).join("")}
    ${renderPreferencesFootnote(input.userId, "daily")}
  `, preheader);
  const text = [
    "LicitaCheck | Lembrete de oportunidades de hoje",
    "",
    `Ola, ${firstName(input.recipientName)}.`,
    "Estas sao as oportunidades com data-chave hoje. A ideia e simples: lembrar o que merece sua atencao antes que o dia operacional comece.",
    "Priorize as que fizerem sentido, confira documentos e deixe a decisao encaminhada com o minimo de retrabalho.",
    "",
    "Resumo:",
    `- Total analisados: ${summary.total}`,
    `- Prioritarios: ${summary.prioritized}`,
    `- Recomendados: ${summary.recommended}`,
    `- Em analise: ${summary.attention}`,
    "",
    ...input.items.flatMap((item) => [
      `${item.agency} — ${compactOpportunityType(item.modality)}`,
      `Objeto: ${item.summary}`,
      `Valor estimado: ${formatEstimatedValue(item.estimatedValue)}`,
      `Data-chave: ${formatDigestDeadline(item.deadline)}`,
      `Aderencia: ${formatDigestScore(item.score)}`,
      `Recomendacao: ${formatDigestDecision(item.decisionAction)}`,
      "Pontos de atencao:",
      ...formatDigestAttentionPoints(item).map((point) => `- ${point}`),
      `Abrir analise: ${item.radarUrl}`,
      ""
    ]),
    `Preferencias de notificacao: ${buildAccountPreferencesUrl()}`,
    `Cancelar digest diario: ${buildUnsubscribeUrl({ userId: input.userId, mode: "daily" })}`
  ].join("\n");

  return {
    subject,
    html,
    text
  };
}

function buildWeeklyDigestEmail(input: {
  recipientName: string;
  userId: string;
  windowKey: string;
  items: ScoredOpportunity[];
}) {
  const safeName = escapeHtml(firstName(input.recipientName));
  const summary = summarizeDigestItems(input.items);
  const agenda = buildWeeklyAgenda(input.items);
  // Subject options (pick one):
  // A) `Agenda da semana: ${summary.total} licitação${summary.total !== 1 ? "ões" : ""} selecionada${summary.total !== 1 ? "s" : ""} para o seu perfil`
  // B) `LicitaCheck: ${summary.prioritized} prioritária${summary.prioritized !== 1 ? "s" : ""} esta semana — semana de ${formatDatePtBr(input.windowKey)}`
  // C) `Sua pauta comercial da semana — ${summary.total} editais no radar`
  // D) `Semana de ${formatDatePtBr(input.windowKey)}: ${summary.total} oportunidade${summary.total !== 1 ? "s" : ""} selecionadas`
  // E) `Radar semanal: escolha onde agir primeiro (${summary.prioritized} prioritária${summary.prioritized !== 1 ? "s" : ""})`
  const subject = `LicitaCheck | Oportunidades da semana — ${summary.total} licitação${summary.total !== 1 ? "ões" : ""} selecionada${summary.total !== 1 ? "s" : ""} para o seu perfil`;
  const preheader = `Licitações organizadas por dia — escolha onde agir primeiro e antecipe propostas com maior chance de retorno.`;
  const html = buildShellHtml(`
    <h1 style="margin:0 0 14px;color:#0f172a;font-size:20px;font-weight:700;line-height:1.3;">Agenda da semana — ${escapeHtml(formatDatePtBr(input.windowKey))}</h1>
    <p style="margin:0 0 10px;color:#334155;">Olá, ${safeName}.</p>
    <p style="margin:0 0 18px;color:#334155;">Selecionamos as licitações mais relevantes desta semana. Use como pauta comercial: escolha onde agir primeiro, valide os documentos críticos e antecipe propostas com maior chance de retorno.</p>
    <p style="margin:0 0 20px;">
      <a href="${escapeHtml(buildAgendaAddManyUrl(input.items))}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:11px 18px;border-radius:6px;">Adicionar todas na agenda</a>
    </p>
    ${renderDigestSummaryBox(summary)}
    ${agenda.map((day) => renderWeeklyAgendaDay(day)).join("")}
    ${renderPreferencesFootnote(input.userId, "weekly")}
  `, preheader);
  const text = [
    `LicitaCheck | Oportunidades da semana (${formatDatePtBr(input.windowKey)})`,
    "",
    `Ola, ${firstName(input.recipientName)}.`,
    "Selecionamos as licitacoes mais relevantes que acontecem entre segunda e sexta para voce entrar na semana com foco, prioridade e menos tempo perdido em edital desalinhado.",
    "Use este mapa como uma pauta comercial: escolha onde agir primeiro, valide documentos criticos e antecipe propostas com melhor chance de retorno.",
    "",
    "Resumo:",
    `- Total analisados: ${summary.total}`,
    `- Prioritarios: ${summary.prioritized}`,
    `- Recomendados: ${summary.recommended}`,
    `- Em analise: ${summary.attention}`,
    "",
    ...agenda.flatMap((day) => [
      day.label,
      ...day.items.flatMap((item) => [
        `${item.agency} — ${compactOpportunityType(item.modality)}`,
        `Objeto: ${item.summary}`,
        `Valor estimado: ${formatEstimatedValue(item.estimatedValue)}`,
        `Prazo: ${formatDigestDeadline(item.deadline)}`,
        `Aderencia: ${formatDigestScore(item.score)}`,
        `Recomendacao: ${formatDigestDecision(item.decisionAction)}`,
        "Pontos de atencao:",
        ...formatDigestAttentionPoints(item).map((point) => `- ${point}`),
        `Abrir analise: ${item.radarUrl}`,
        ""
      ])
    ]),
    `Preferencias de notificacao: ${buildAccountPreferencesUrl()}`,
    `Cancelar digest semanal: ${buildUnsubscribeUrl({ userId: input.userId, mode: "weekly" })}`
  ].join("\n");

  return {
    subject,
    html,
    text
  };
}

function buildWeeklyAgenda(items: ScoredOpportunity[]) {
  const groups = new Map<number, ScoredOpportunity[]>();
  for (const item of items) {
    const date = item.deadline ? new Date(item.deadline) : null;
    const weekday = date && !Number.isNaN(date.getTime()) ? getSaoPauloWeekday(date) : 0;
    const key = weekday >= 1 && weekday <= 5 ? weekday : 0;
    const current = groups.get(key) ?? [];
    current.push(item);
    groups.set(key, current);
  }

  return [1, 2, 3, 4, 5, 0]
    .map((weekday) => ({
      weekday,
      label: weekday === 0 ? "Sem data definida" : formatWeekdayLabel(weekday),
      items: (groups.get(weekday) ?? []).slice(0, defaultWeeklyDigestMaxItemsPerDay)
    }))
    .filter((group) => group.items.length > 0);
}

function renderWeeklyAgendaDay(day: ReturnType<typeof buildWeeklyAgenda>[number]) {
  return `
<div style="margin:0 0 28px;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;">
    <tr>
      <td style="padding:9px 14px;background:#f8fafc;border-left:4px solid #0f172a;border-radius:0 4px 4px 0;">
        <span style="font-size:12px;font-weight:800;color:#0f172a;text-transform:uppercase;letter-spacing:0.6px;">${escapeHtml(day.label)}</span>
        <span style="font-size:11px;color:#94a3b8;margin-left:10px;">${day.items.length} oportunidade${day.items.length !== 1 ? "s" : ""}</span>
      </td>
    </tr>
  </table>
  ${day.items.map((item) => renderDigestOpportunityCard(item)).join("")}
</div>`;
}

function formatWeekdayLabel(weekday: number) {
  if (weekday === 1) {
    return "Segunda-feira";
  }

  if (weekday === 2) {
    return "Terça-feira";
  }

  if (weekday === 3) {
    return "Quarta-feira";
  }

  if (weekday === 4) {
    return "Quinta-feira";
  }

  return "Sexta-feira";
}

function renderDigestSummaryBox(summary: ReturnType<typeof summarizeDigestItems>) {
  return `
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;background:#f8fafc;">
  <tr>
    <td width="25%" align="center" style="padding:14px 8px;border-right:1px solid #e2e8f0;vertical-align:top;">
      <div style="font-size:24px;font-weight:800;color:#0f172a;line-height:1;">${summary.total}</div>
      <div style="font-size:10px;color:#64748b;margin-top:4px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">Analisadas</div>
    </td>
    <td width="25%" align="center" style="padding:14px 8px;border-right:1px solid #e2e8f0;vertical-align:top;">
      <div style="font-size:24px;font-weight:800;color:#16a34a;line-height:1;">${summary.prioritized}</div>
      <div style="font-size:10px;color:#64748b;margin-top:4px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">Prioritárias</div>
    </td>
    <td width="25%" align="center" style="padding:14px 8px;border-right:1px solid #e2e8f0;vertical-align:top;">
      <div style="font-size:24px;font-weight:800;color:#0ea5e9;line-height:1;">${summary.recommended}</div>
      <div style="font-size:10px;color:#64748b;margin-top:4px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">Recomendadas</div>
    </td>
    <td width="25%" align="center" style="padding:14px 8px;vertical-align:top;">
      <div style="font-size:24px;font-weight:800;color:#f59e0b;line-height:1;">${summary.attention}</div>
      <div style="font-size:10px;color:#64748b;margin-top:4px;font-weight:600;text-transform:uppercase;letter-spacing:0.4px;">Em análise</div>
    </td>
  </tr>
</table>`;
}

function renderDigestOpportunityCard(item: ScoredOpportunity) {
  const attention = formatDigestAttentionPoints(item);
  const scorePercent = Math.round(Math.max(0, Math.min(1, item.score)) * 100);
  const scoreBarFill = Math.round(scorePercent * 0.76);

  const urgencyColor = item.urgency === "HIGH" ? "#ef4444" : item.urgency === "MEDIUM" ? "#f59e0b" : "#94a3b8";
  const urgencyLabel = item.urgency === "HIGH" ? "Urgente" : item.urgency === "MEDIUM" ? "Atenção" : "Normal";

  const accentColor = item.decisionAction === "PRIORIZAR" ? "#16a34a" : "#0ea5e9";
  const decisionLabel = item.decisionAction === "PRIORIZAR" ? "PRIORIZAR" : "ANALISAR";

  return `
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;border:1px solid #e2e8f0;border-left:4px solid ${accentColor};border-radius:8px;overflow:hidden;background:#ffffff;">
  <tr>
    <td style="padding:13px 16px 10px;border-bottom:1px solid #f1f5f9;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td style="vertical-align:top;">
            <div style="font-size:13px;font-weight:700;color:#0f172a;line-height:1.3;">${escapeHtml(item.agency)}</div>
            <div style="font-size:11px;color:#64748b;margin-top:3px;">${escapeHtml(compactOpportunityType(item.modality))} &bull; ${escapeHtml(item.location)}</div>
          </td>
          <td align="right" style="vertical-align:top;white-space:nowrap;padding-left:12px;">
            <span style="display:inline-block;padding:3px 9px;border-radius:12px;font-size:10px;font-weight:700;color:#ffffff;background:${urgencyColor};">${urgencyLabel}</span>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:10px 16px 8px;">
      <div style="font-size:13px;color:#0f172a;line-height:1.55;">${escapeHtml(truncateText(item.summary, 200))}</div>
    </td>
  </tr>
  <tr>
    <td style="padding:0 16px 12px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td width="34%" style="vertical-align:top;padding-right:8px;">
            <div style="font-size:10px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">Valor estimado</div>
            <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:3px;">${escapeHtml(formatEstimatedValue(item.estimatedValue))}</div>
          </td>
          <td width="33%" style="vertical-align:top;padding-right:8px;">
            <div style="font-size:10px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">Sessão pública</div>
            <div style="font-size:12px;font-weight:700;color:#0f172a;margin-top:3px;">${escapeHtml(formatDigestDeadline(item.deadline))}</div>
          </td>
          <td width="33%" style="vertical-align:top;">
            <div style="font-size:10px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;">Aderência</div>
            <table cellpadding="0" cellspacing="0" border="0" style="margin-top:5px;background:#e2e8f0;border-radius:3px;width:76px;height:5px;overflow:hidden;">
              <tr>
                <td width="${scoreBarFill}" style="background:${accentColor};height:5px;"></td>
                <td style="background:#e2e8f0;height:5px;"></td>
              </tr>
            </table>
            <div style="font-size:11px;font-weight:700;color:${accentColor};margin-top:3px;">${scorePercent}%</div>
          </td>
        </tr>
      </table>
    </td>
  </tr>
  <tr>
    <td style="padding:0 16px 12px;">
      <span style="display:inline-block;padding:3px 10px;border-radius:4px;font-size:10px;font-weight:700;color:#ffffff;background:${accentColor};">${decisionLabel}</span>
      ${attention.map((point) => `<div style="font-size:12px;color:#475569;margin-top:6px;padding-left:10px;border-left:2px solid #e2e8f0;line-height:1.5;">${escapeHtml(point)}</div>`).join("")}
    </td>
  </tr>
  <tr>
    <td style="padding:10px 16px 14px;border-top:1px solid #f1f5f9;">
      <a href="${escapeHtml(item.radarUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-weight:700;font-size:12px;padding:9px 16px;border-radius:6px;">Ver análise completa</a>
      <a href="${escapeHtml(buildAgendaAddUrl(item.opportunityId))}" style="display:inline-block;margin-left:8px;background:#ffffff;color:#0f172a;text-decoration:none;font-weight:600;font-size:12px;padding:8px 14px;border-radius:6px;border:1px solid #cbd5e1;">+ Agenda</a>
    </td>
  </tr>
</table>`;
}

function buildShellHtml(content: string, preheader?: string) {
  const preheaderHtml = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;color:#f8fafc;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
    : "";
  const accountUrl = escapeHtml(buildAccountPreferencesUrl());
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
${preheaderHtml}
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f5f9;">
  <tr><td align="center" style="padding:24px 16px;">
    <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr>
        <td style="background:#0f172a;padding:18px 28px;">
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td>
                <span style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">LicitaCheck</span>
                <span style="display:inline-block;margin-left:10px;font-size:11px;color:#94a3b8;font-weight:400;vertical-align:middle;">Radar de Oportunidades</span>
              </td>
              <td align="right">
                <span style="font-size:10px;color:#475569;">licitacheck.com.br</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:28px 28px 20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#334155;line-height:1.6;">
          ${content}
        </td>
      </tr>
      <tr>
        <td style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.6;">Este e-mail foi gerado automaticamente. Você está recebendo porque configurou notificações de oportunidades em sua conta. <a href="${accountUrl}" style="color:#64748b;text-decoration:underline;">Gerenciar preferências</a>.</p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

function renderPreferencesFootnote(userId: string, mode: "daily" | "weekly" | "all") {
  const accountUrl = escapeHtml(buildAccountPreferencesUrl());
  const unsubscribeUrl = escapeHtml(buildUnsubscribeUrl({ userId, mode }));
  return `
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0;border-top:1px solid #e2e8f0;">
  <tr>
    <td style="padding:16px 0 4px;">
      <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.7;">
        Você está recebendo este e-mail porque ativou o monitoramento de oportunidades no LicitaCheck. &nbsp;
        <a href="${accountUrl}" style="color:#64748b;text-decoration:underline;">Ajustar preferências</a> &nbsp;&bull;&nbsp;
        <a href="${unsubscribeUrl}" style="color:#64748b;text-decoration:underline;">Cancelar este tipo de notificação</a>
      </p>
    </td>
  </tr>
</table>`;
}

function buildAccountPreferencesUrl() {
  const baseUrl = serverEnv.APP_BASE_URL.replace(/\/+$/, "");
  return `${baseUrl}/account`;
}

function buildAgendaAddUrl(opportunityId: string) {
  const baseUrl = serverEnv.APP_BASE_URL.replace(/\/+$/, "");
  return `${baseUrl}/agenda?add=${encodeURIComponent(opportunityId)}`;
}

function buildAgendaAddManyUrl(items: ScoredOpportunity[]) {
  const baseUrl = serverEnv.APP_BASE_URL.replace(/\/+$/, "");
  const ids = items.map((item) => item.opportunityId).filter(Boolean).slice(0, 30);
  return `${baseUrl}/agenda?addMany=${encodeURIComponent(ids.join(","))}`;
}

function formatScore(value: number) {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

function formatUrgency(value: "HIGH" | "MEDIUM" | "LOW") {
  if (value === "HIGH") {
    return "Alta";
  }

  if (value === "MEDIUM") {
    return "Media";
  }

  return "Baixa";
}

function compactOpportunityType(value: string) {
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : "Tipo não informado";
}

function formatEstimatedValue(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "Não informado";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatDigestDeadline(value: string | null) {
  if (!value) {
    return "Ver edital";
  }

  return formatDatePtBr(value);
}

function formatDigestScore(value: number) {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

function formatDigestDecision(action: RadarOpportunityDecisionAction) {
  if (action === "PRIORIZAR") {
    return "Priorizar";
  }

  if (action === "ANALISAR") {
    return "Analisar";
  }

  return "Analisar";
}

function formatDigestAttentionPoints(item: ScoredOpportunity) {
  const points = item.attentionPoints.filter((point) => point.trim().length > 0).slice(0, 2);
  return points.length > 0 ? points : ["Ver edital para validar detalhes da oportunidade."];
}

function summarizeDigestItems(items: ScoredOpportunity[]) {
  const prioritized = items.filter((item) => item.decisionAction === "PRIORIZAR").length;
  const attention = items.filter((item) => item.decisionAction === "ANALISAR").length;

  return {
    total: items.length,
    prioritized,
    recommended: items.length,
    attention
  };
}

function formatDatePtBr(value: string | null) {
  if (!value) {
    return "Nao informado";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: SAO_PAULO_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

function firstName(value: string) {
  return value.trim().split(/\s+/)[0] || "Cliente";
}

function truncateText(value: string, maxLength: number) {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function normalizeHashText(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function buildContentHash(value: unknown) {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

function stableStringify(value: unknown): string {
  if (value == null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }

  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    .join(",")}}`;
}

function buildPncpOpportunityUrl(numeroControlePncp: string) {
  const match = numeroControlePncp.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (!match) {
    return "https://pncp.gov.br/app/editais";
  }

  const cnpj = match[1];
  const sequencial = Number(match[2]);
  const ano = match[3];
  return `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${sequencial}`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isUniqueConstraintError(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function clampInt(
  value: number | undefined | null,
  min: number,
  max: number,
  fallback: number
) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, Math.trunc(numeric)));
}

export const opportunityEmailInternals = {
  buildWindow,
  buildDedupKey,
  buildContentHash,
  normalizeDeliveryMode,
  buildDailyDigestEmail,
  buildWeeklyDigestEmail,
  summarizeDigestItems,
  selectFallbackDispatchRows
};
