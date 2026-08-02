import type { BidAutomationMode, Prisma } from "@prisma/client";

import { ensureUserSubscription } from "@/server/billing/plan-service";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import {
  parseBidSimulationRounds,
  resolveAllowedBidModes,
  resolveAutoBidLiveEnabled,
  simulateOpportunityBidding
} from "@/server/services/opportunity/opportunity-bid-service";

type BidAutomationCandidateProfile = {
  id: string;
  userId: string;
  analysisId: string;
  mode: BidAutomationMode;
  maxRounds: number;
  lastSimulatedAt: Date | null;
  analysis: {
    id: string;
    userId: string;
    caseName: string;
  } | null;
};

type SimulatedOutcome = {
  analysisId: string;
  caseName: string;
  round: number;
  estimatedWinRate: number;
};

type UserAutomationSummary = {
  userId: string;
  outcomes: SimulatedOutcome[];
};

export type OpportunityBidAutomationDispatchResult = {
  dayKey: string;
  lockAcquired: boolean;
  lockSkipped: boolean;
  dryRun: boolean;
  processedProfiles: number;
  simulatedProfiles: number;
  skippedAlreadySimulated: number;
  skippedPlanRestricted: number;
  skippedLiveDisabled: number;
  skippedLiveGuardrails: number;
  skippedInvalidContext: number;
  autoDisabledProfiles: number;
  notificationUsers: number;
  failedProfiles: number;
};

export type UserBidAutomationSummary = {
  enabledProfiles: number;
  autoDryRunProfiles: number;
  autoLiveProfiles: number;
  simulatedTodayProfiles: number;
  lastSimulatedAt: string | null;
  items: Array<{
    analysisId: string;
    caseName: string;
    agency: string;
    mode: BidAutomationMode;
    isEnabled: boolean;
    lastSimulatedAt: string | null;
    bestRound: number | null;
    bestEstimatedWinRate: number | null;
  }>;
};

const bidAutomationLogger = logger.child({
  scope: "opportunity-bid-automation-service"
});

const advisoryLockKey = "opportunity_bid_automation_dispatch";

function clampMaxProfiles(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 200;
  }

  return Math.min(Math.max(Math.trunc(value), 1), 2_000);
}

function buildUtcDayWindow(now = new Date()) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

function buildDayKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function wasSimulatedToday(date: Date | null, now = new Date()) {
  if (!date) {
    return false;
  }

  const { start, end } = buildUtcDayWindow(now);
  const timestamp = date.getTime();
  return timestamp >= start.getTime() && timestamp < end.getTime();
}

function pickBestOutcome(outcomes: SimulatedOutcome[]) {
  if (outcomes.length === 0) {
    return null;
  }

  return [...outcomes].sort((left, right) => {
    if (right.estimatedWinRate !== left.estimatedWinRate) {
      return right.estimatedWinRate - left.estimatedWinRate;
    }

    return left.round - right.round;
  })[0];
}

function resolveBestRoundFromSnapshot(value: Prisma.JsonValue | null) {
  const rounds = parseBidSimulationRounds(value);
  if (rounds.length === 0) {
    return {
      round: null,
      estimatedWinRate: null
    } as const;
  }

  const best = [...rounds].sort((left, right) => {
    if (right.estimatedWinRate !== left.estimatedWinRate) {
      return right.estimatedWinRate - left.estimatedWinRate;
    }

    return left.round - right.round;
  })[0];

  return {
    round: best.round,
    estimatedWinRate: best.estimatedWinRate
  } as const;
}

function resolveErrorCode(error: unknown) {
  if (!error || typeof error !== "object") {
    return null;
  }

  const maybeCode = (error as { code?: unknown }).code;
  return typeof maybeCode === "string" && maybeCode.trim() ? maybeCode : null;
}

async function tryAcquireDispatchLock() {
  const rows = await prisma.$queryRaw<Array<{ locked: boolean }>>`
    SELECT pg_try_advisory_lock(hashtext(${advisoryLockKey})) AS locked
  `;

  return rows[0]?.locked === true;
}

async function releaseDispatchLock() {
  await prisma.$queryRaw`
    SELECT pg_advisory_unlock(hashtext(${advisoryLockKey}))
  `;
}

async function listCandidateProfiles(input: {
  userId?: string;
  maxProfiles: number;
}): Promise<BidAutomationCandidateProfile[]> {
  return prisma.opportunityBidProfile.findMany({
    where: {
      isEnabled: true,
      mode: {
        in: ["AUTO_DRY_RUN", "AUTO_LIVE"]
      },
      ...(input.userId
        ? {
            userId: input.userId
          }
        : {}),
      analysis: {
        kind: "OPPORTUNITY_SCOUT"
      }
    },
    orderBy: [
      {
        updatedAt: "asc"
      },
      {
        createdAt: "asc"
      }
    ],
    take: input.maxProfiles,
    select: {
      id: true,
      userId: true,
      analysisId: true,
      mode: true,
      maxRounds: true,
      lastSimulatedAt: true,
      analysis: {
        select: {
          id: true,
          userId: true,
          caseName: true
        }
      }
    }
  });
}

async function disableBidAutomationProfile(profileId: string) {
  await prisma.opportunityBidProfile.update({
    where: {
      id: profileId
    },
    data: {
      isEnabled: false
    }
  });
}

async function notifyUserAutomationSummary(input: UserAutomationSummary) {
  const best = pickBestOutcome(input.outcomes);
  if (!best) {
    return false;
  }

  const summaryText =
    input.outcomes.length === 1
      ? `Simulação automática de lances concluída: melhor chance estimada de ${best.estimatedWinRate}% no round ${best.round}.`
      : `Simulação automática concluída em ${input.outcomes.length} casos. Melhor chance estimada: ${best.estimatedWinRate}% no round ${best.round}.`;

  const detailText =
    input.outcomes.length === 1
      ? `Caso: ${best.caseName}.`
      : `Melhor caso desta rodada: ${best.caseName}.`;

  const notification = await createUserNotification({
    userId: input.userId,
    type: "SYSTEM",
    title: "Rodada automática de lances",
    message: `${summaryText} ${detailText}`,
    linkUrl: `/opportunities/${best.analysisId}`,
    metadata: {
      scope: "opportunity-bid-automation",
      generatedAt: new Date().toISOString(),
      opportunities: input.outcomes.slice(0, 8)
    }
  });

  return Boolean(notification?.id);
}

export async function dispatchOpportunityBidAutomation(input?: {
  userId?: string;
  maxProfiles?: number;
  force?: boolean;
  dryRun?: boolean;
}): Promise<OpportunityBidAutomationDispatchResult> {
  const now = new Date();
  const dayKey = buildDayKey(now);
  const maxProfiles = clampMaxProfiles(input?.maxProfiles);
  const force = input?.force === true;
  const dryRun = input?.dryRun === true;
  const liveEnabled = resolveAutoBidLiveEnabled();

  const lockAcquired = await tryAcquireDispatchLock();
  if (!lockAcquired) {
    return {
      dayKey,
      lockAcquired: false,
      lockSkipped: true,
      dryRun,
      processedProfiles: 0,
      simulatedProfiles: 0,
      skippedAlreadySimulated: 0,
      skippedPlanRestricted: 0,
      skippedLiveDisabled: 0,
      skippedLiveGuardrails: 0,
      skippedInvalidContext: 0,
      autoDisabledProfiles: 0,
      notificationUsers: 0,
      failedProfiles: 0
    };
  }

  let processedProfiles = 0;
  let simulatedProfiles = 0;
  let skippedAlreadySimulated = 0;
  let skippedPlanRestricted = 0;
  let skippedLiveDisabled = 0;
  let skippedLiveGuardrails = 0;
  let skippedInvalidContext = 0;
  let autoDisabledProfiles = 0;
  let notificationUsers = 0;
  let failedProfiles = 0;
  const subscriptionCache = new Map<
    string,
    Awaited<ReturnType<typeof ensureUserSubscription>>
  >();
  const outcomesByUser = new Map<string, SimulatedOutcome[]>();

  try {
    const candidates = await listCandidateProfiles({
      userId: input?.userId,
      maxProfiles
    });

    for (const profile of candidates) {
      processedProfiles += 1;

      if (!profile.analysis || profile.analysis.userId !== profile.userId) {
        skippedInvalidContext += 1;
        continue;
      }
      const analysis = profile.analysis;

      if (!force && wasSimulatedToday(profile.lastSimulatedAt, now)) {
        skippedAlreadySimulated += 1;
        continue;
      }

      let subscription = subscriptionCache.get(profile.userId);
      if (!subscription) {
        subscription = await ensureUserSubscription(profile.userId);
        subscriptionCache.set(profile.userId, subscription);
      }

      const allowedModes = resolveAllowedBidModes(subscription.plan.key);
      if (!allowedModes.includes(profile.mode)) {
        skippedPlanRestricted += 1;

        if (!dryRun) {
          await disableBidAutomationProfile(profile.id);
          autoDisabledProfiles += 1;
        }

        continue;
      }

      if (profile.mode === "AUTO_LIVE" && !liveEnabled) {
        skippedLiveDisabled += 1;
        continue;
      }

      if (dryRun) {
        simulatedProfiles += 1;
        continue;
      }

      try {
        const executionMode = profile.mode === "AUTO_LIVE" ? "AUTO_LIVE" : "AUTO_DRY_RUN";
        const simulation = await simulateOpportunityBidding({
          userId: profile.userId,
          analysisId: profile.analysisId,
          rounds: profile.maxRounds,
          executionMode
        });
        const bestRound = pickBestOutcome(
          simulation.rounds.map((round) => ({
            analysisId: profile.analysisId,
            caseName: analysis.caseName,
            round: round.round,
            estimatedWinRate: round.estimatedWinRate
          }))
        );
        if (bestRound) {
          const outcomes = outcomesByUser.get(profile.userId) ?? [];
          outcomes.push(bestRound);
          outcomesByUser.set(profile.userId, outcomes);
        }

        simulatedProfiles += 1;
      } catch (error) {
        const errorCode = resolveErrorCode(error);
        if (profile.mode === "AUTO_LIVE" && errorCode === "BID_AUTOMATION_LIVE_GUARDRAIL_BLOCKED") {
          skippedLiveGuardrails += 1;

          await disableBidAutomationProfile(profile.id);
          autoDisabledProfiles += 1;

          bidAutomationLogger.info("Live automation profile auto-disabled by guardrail policy.", {
            profileId: profile.id,
            userId: profile.userId,
            analysisId: profile.analysisId,
            mode: profile.mode,
            errorCode
          });
          continue;
        }

        failedProfiles += 1;
        bidAutomationLogger.warn("Bid automation simulation failed for profile.", {
          profileId: profile.id,
          userId: profile.userId,
          analysisId: profile.analysisId,
          mode: profile.mode,
          error
        });
      }
    }

    if (!dryRun) {
      for (const [userId, outcomes] of outcomesByUser) {
        const notified = await notifyUserAutomationSummary({
          userId,
          outcomes
        });

        if (notified) {
          notificationUsers += 1;
        }
      }
    }

    return {
      dayKey,
      lockAcquired: true,
      lockSkipped: false,
      dryRun,
      processedProfiles,
      simulatedProfiles,
      skippedAlreadySimulated,
      skippedPlanRestricted,
      skippedLiveDisabled,
      skippedLiveGuardrails,
      skippedInvalidContext,
      autoDisabledProfiles,
      notificationUsers,
      failedProfiles
    };
  } finally {
    await releaseDispatchLock();
  }
}

export async function getUserBidAutomationSummary(input: {
  userId: string;
  limit?: number;
}): Promise<UserBidAutomationSummary> {
  const limit = Math.min(Math.max(Math.trunc(input.limit ?? 6), 1), 20);
  const rows = await prisma.opportunityBidProfile.findMany({
    where: {
      userId: input.userId,
      mode: {
        in: ["AUTO_DRY_RUN", "AUTO_LIVE"]
      },
      analysis: {
        kind: "OPPORTUNITY_SCOUT"
      }
    },
    orderBy: [
      {
        isEnabled: "desc"
      },
      {
        lastSimulatedAt: "desc"
      },
      {
        updatedAt: "desc"
      }
    ],
    take: limit,
    select: {
      analysisId: true,
      mode: true,
      isEnabled: true,
      lastSimulatedAt: true,
      simulationSnapshot: true,
      analysis: {
        select: {
          caseName: true,
          agency: true
        }
      }
    }
  });
  const enabledProfiles = rows.filter((item) => item.isEnabled).length;
  const autoDryRunProfiles = rows.filter((item) => item.isEnabled && item.mode === "AUTO_DRY_RUN").length;
  const autoLiveProfiles = rows.filter((item) => item.isEnabled && item.mode === "AUTO_LIVE").length;
  const simulatedTodayProfiles = rows.filter(
    (item) => item.isEnabled && wasSimulatedToday(item.lastSimulatedAt)
  ).length;
  const lastSimulatedAt = rows
    .map((item) => item.lastSimulatedAt)
    .filter((value): value is Date => value instanceof Date)
    .sort((left, right) => right.getTime() - left.getTime())[0];

  return {
    enabledProfiles,
    autoDryRunProfiles,
    autoLiveProfiles,
    simulatedTodayProfiles,
    lastSimulatedAt: lastSimulatedAt?.toISOString() ?? null,
    items: rows.map((item) => {
      const best = resolveBestRoundFromSnapshot(item.simulationSnapshot);
      return {
        analysisId: item.analysisId,
        caseName: item.analysis?.caseName ?? "Caso sem titulo",
        agency: item.analysis?.agency ?? "Órgão não informado",
        mode: item.mode,
        isEnabled: item.isEnabled,
        lastSimulatedAt: item.lastSimulatedAt?.toISOString() ?? null,
        bestRound: best.round,
        bestEstimatedWinRate: best.estimatedWinRate
      };
    })
  };
}
