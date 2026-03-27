import { Prisma, type BillingCheckoutStatus, type PlanKey, type UserRole } from "@prisma/client";

import { prisma } from "@/server/db";
import {
  changeUserPlan,
  ensureBasePlansAndSettings,
  getAllPlansForAdmin,
  getSiteSettings
} from "@/server/billing/plan-service";
import {
  clearRuntimeAiProviderCache,
  type RuntimeAiProvider
} from "@/server/services/ai/ai-provider-config";

type RadarSearchSourceMetric = {
  source: string;
  count: number;
  sharePercent: number;
};

type RadarSearchLogSnapshot = {
  id: string;
  userId: string | null;
  query: string | null;
  source: string;
  success: boolean;
  totalResults: number | null;
  returnedResults: number | null;
  durationMs: number | null;
  errorCode: string | null;
  createdAt: Date;
};

export type AdminRadarMetrics = {
  windowDays: number;
  totalSearches: number;
  successfulSearches: number;
  failedSearches: number;
  errorRatePercent: number;
  averageLatencyMs: number | null;
  mostUsedSource: string | null;
  sourceBreakdown: RadarSearchSourceMetric[];
  recentLogs: RadarSearchLogSnapshot[];
};

export type AdminRadarDigestRecipient = {
  userId: string;
  userName: string;
  userEmail: string;
  recipientEmail: string;
  cnpj: string;
  lastDigestSentAt: Date | null;
  lastDigestWeekKey: string | null;
  lastDigestItemCount: number | null;
};

export type AdminRadarDigestDispatch = {
  id: string;
  userId: string;
  recipientEmail: string;
  itemCount: number;
  weekKey: string;
  sentAt: Date;
};

export type AdminRadarDigestMetrics = {
  enabledProfiles: number;
  withRecipientOverride: number;
  sentThisWeek: number;
  eligibleRecipients: AdminRadarDigestRecipient[];
  recentDispatches: AdminRadarDigestDispatch[];
};

export type AdminBillingTransaction = {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  provider: "MERCADO_PAGO";
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  amountCents: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELED";
  externalReference: string;
  providerCheckoutId: string | null;
  createdAt: Date;
  paidAt: Date | null;
};

export type AdminBillingOverview = {
  monthLabel: string;
  receivedCentsInMonth: number;
  approvedTransactionsInMonth: number;
  pendingTransactionsInMonth: number;
  rejectedTransactionsInMonth: number;
  canceledTransactionsInMonth: number;
  buyersInMonth: number;
  approvalRatePercent: number;
  topPlansThisMonth: Array<{
    planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
    count: number;
    amountCents: number;
  }>;
  recentTransactions: AdminBillingTransaction[];
};

function buildWeekKey(date: Date) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - weekday);
  return utc.toISOString().slice(0, 10);
}

function isMissingTableError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

async function getAdminRadarMetrics(): Promise<AdminRadarMetrics> {
  const windowDays = 14;
  const now = Date.now();
  const since = new Date(now - windowDays * 24 * 60 * 60 * 1000);

  const emptyMetrics: AdminRadarMetrics = {
    windowDays,
    totalSearches: 0,
    successfulSearches: 0,
    failedSearches: 0,
    errorRatePercent: 0,
    averageLatencyMs: null,
    mostUsedSource: null,
    sourceBreakdown: [
      { source: "index-fresh", count: 0, sharePercent: 0 },
      { source: "index-stale", count: 0, sharePercent: 0 },
      { source: "pncp-live", count: 0, sharePercent: 0 },
      { source: "pncp-hybrid", count: 0, sharePercent: 0 },
      { source: "pncp-search-live", count: 0, sharePercent: 0 },
      { source: "pncp-stale-cache", count: 0, sharePercent: 0 },
      { source: "memory-cache", count: 0, sharePercent: 0 }
    ],
    recentLogs: []
  };

  try {
    const [windowLogs, recentLogs] = await Promise.all([
      prisma.radarSearchLog.findMany({
        where: {
          createdAt: {
            gte: since
          }
        },
        select: {
          source: true,
          success: true,
          durationMs: true
        }
      }),
      prisma.radarSearchLog.findMany({
        orderBy: {
          createdAt: "desc"
        },
        take: 120,
        select: {
          id: true,
          userId: true,
          query: true,
          source: true,
          success: true,
          totalResults: true,
          returnedResults: true,
          durationMs: true,
          errorCode: true,
          createdAt: true
        }
      })
    ]);

    const totalSearches = windowLogs.length;
    const successfulSearches = windowLogs.filter((log) => log.success).length;
    const failedSearches = totalSearches - successfulSearches;
    const errorRatePercent =
      totalSearches > 0 ? Number(((failedSearches / totalSearches) * 100).toFixed(2)) : 0;
    const latencyValues = windowLogs
      .map((log) => log.durationMs)
      .filter((value): value is number => typeof value === "number" && value >= 0);
    const averageLatencyMs =
      latencyValues.length > 0
        ? Math.round(latencyValues.reduce((total, value) => total + value, 0) / latencyValues.length)
        : null;

    const sourceCounts = new Map<string, number>();
    for (const item of windowLogs) {
      const key = item.source || "unknown";
      sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1);
    }

    const sourceOrder = [
      "index-fresh",
      "index-stale",
      "pncp-live",
      "pncp-hybrid",
      "pncp-search-live",
      "pncp-stale-cache",
      "memory-cache"
    ];

    const knownBreakdown = sourceOrder.map((source) => {
      const count = sourceCounts.get(source) ?? 0;
      return {
        source,
        count,
        sharePercent: totalSearches > 0 ? Number(((count / totalSearches) * 100).toFixed(2)) : 0
      };
    });

    const extraBreakdown = [...sourceCounts.entries()]
      .filter(([source]) => !sourceOrder.includes(source))
      .sort((left, right) => right[1] - left[1])
      .map(([source, count]) => ({
        source,
        count,
        sharePercent: totalSearches > 0 ? Number(((count / totalSearches) * 100).toFixed(2)) : 0
      }));

    const sourceBreakdown = [...knownBreakdown, ...extraBreakdown];
    const mostUsedSource =
      sourceBreakdown
        .filter((item) => item.count > 0)
        .sort((left, right) => right.count - left.count)[0]?.source ?? null;

    return {
      windowDays,
      totalSearches,
      successfulSearches,
      failedSearches,
      errorRatePercent,
      averageLatencyMs,
      mostUsedSource,
      sourceBreakdown,
      recentLogs
    };
  } catch (error) {
    if (isMissingTableError(error)) {
      return emptyMetrics;
    }

    throw error;
  }
}

async function getAdminRadarDigestMetrics(): Promise<AdminRadarDigestMetrics> {
  const empty: AdminRadarDigestMetrics = {
    enabledProfiles: 0,
    withRecipientOverride: 0,
    sentThisWeek: 0,
    eligibleRecipients: [],
    recentDispatches: []
  };

  try {
    const currentWeekKey = buildWeekKey(new Date());
    const [profiles, sentThisWeek, recentDispatches] = await Promise.all([
      prisma.userBusinessProfile.findMany({
        where: {
          opportunityDigestEnabled: true
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              emailVerifiedAt: true
            }
          },
          digestLogs: {
            select: {
              weekKey: true,
              itemCount: true,
              sentAt: true
            },
            orderBy: {
              sentAt: "desc"
            },
            take: 1
          }
        },
        orderBy: {
          updatedAt: "desc"
        },
        take: 500
      }),
      prisma.radarOpportunityDigestLog.count({
        where: {
          weekKey: currentWeekKey
        }
      }),
      prisma.radarOpportunityDigestLog.findMany({
        orderBy: {
          sentAt: "desc"
        },
        take: 120,
        select: {
          id: true,
          userId: true,
          recipientEmail: true,
          itemCount: true,
          weekKey: true,
          sentAt: true
        }
      })
    ]);

    const eligibleRecipients = profiles
      .filter(
        (profile) =>
          profile.user.emailVerifiedAt != null &&
          profile.cnpj.trim().length > 0
      )
      .map((profile) => ({
        userId: profile.userId,
        userName: profile.user.name,
        userEmail: profile.user.email,
        recipientEmail: profile.opportunityDigestEmail ?? profile.user.email,
        cnpj: profile.cnpj,
        lastDigestSentAt: profile.digestLogs[0]?.sentAt ?? null,
        lastDigestWeekKey: profile.digestLogs[0]?.weekKey ?? null,
        lastDigestItemCount:
          typeof profile.digestLogs[0]?.itemCount === "number"
            ? profile.digestLogs[0].itemCount
            : null
      }));

    const withRecipientOverride = eligibleRecipients.filter(
      (recipient) =>
        recipient.recipientEmail.trim().toLowerCase() !==
        recipient.userEmail.trim().toLowerCase()
    ).length;

    return {
      enabledProfiles: eligibleRecipients.length,
      withRecipientOverride,
      sentThisWeek,
      eligibleRecipients,
      recentDispatches
    };
  } catch (error) {
    if (isMissingTableError(error)) {
      return empty;
    }

    throw error;
  }
}

export async function getAdminBillingOverview(input?: {
  transactionsLimit?: number;
}): Promise<AdminBillingOverview> {
  const transactionsLimitRaw = Number(input?.transactionsLimit);
  const transactionsLimit =
    Number.isFinite(transactionsLimitRaw) && transactionsLimitRaw >= 20
      ? Math.min(Math.trunc(transactionsLimitRaw), 1000)
      : 200;
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);
  const monthLabel = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo"
  }).format(now);

  const approvedMonthWhere: Prisma.BillingCheckoutSessionWhereInput = {
    status: "APPROVED",
    paidAt: {
      gte: monthStart,
      lt: monthEnd
    }
  };

  const createdMonthWhere: Prisma.BillingCheckoutSessionWhereInput = {
    createdAt: {
      gte: monthStart,
      lt: monthEnd
    }
  };

  try {
    const [
      approvedMonthAggregate,
      approvedTransactionsInMonth,
      buyersInMonthGroups,
      statusesInMonth,
      planBreakdownRaw,
      recentTransactionsRaw
    ] = await Promise.all([
      prisma.billingCheckoutSession.aggregate({
        where: approvedMonthWhere,
        _sum: {
          amountCents: true
        }
      }),
      prisma.billingCheckoutSession.count({
        where: approvedMonthWhere
      }),
      prisma.billingCheckoutSession.groupBy({
        by: ["userId"],
        where: approvedMonthWhere,
        _count: {
          _all: true
        }
      }),
      prisma.billingCheckoutSession.groupBy({
        by: ["status"],
        where: createdMonthWhere,
        _count: {
          _all: true
        }
      }),
      prisma.billingCheckoutSession.groupBy({
        by: ["planKey"],
        where: approvedMonthWhere,
        _count: {
          _all: true
        },
        _sum: {
          amountCents: true
        }
      }),
      prisma.billingCheckoutSession.findMany({
        orderBy: {
          createdAt: "desc"
        },
        take: transactionsLimit,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true
            }
          }
        }
      })
    ]);

    const countByStatus = new Map<BillingCheckoutStatus, number>();
    for (const item of statusesInMonth) {
      countByStatus.set(item.status, item._count._all);
    }

    const pendingTransactionsInMonth = countByStatus.get("PENDING") ?? 0;
    const rejectedTransactionsInMonth = countByStatus.get("REJECTED") ?? 0;
    const canceledTransactionsInMonth = countByStatus.get("CANCELED") ?? 0;
    const createdTransactionsInMonth = statusesInMonth.reduce(
      (total, item) => total + item._count._all,
      0
    );
    const approvalRatePercent =
      createdTransactionsInMonth > 0
        ? Number(((approvedTransactionsInMonth / createdTransactionsInMonth) * 100).toFixed(2))
        : 0;

    const topPlansThisMonth = planBreakdownRaw
      .map((item) => ({
        planKey: item.planKey,
        count: item._count._all,
        amountCents: item._sum.amountCents ?? 0
      }))
      .sort((left, right) => right.amountCents - left.amountCents)
      .map((item) => ({
        ...item,
        planKey: item.planKey as "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE"
      }));

    const recentTransactions: AdminBillingTransaction[] = recentTransactionsRaw.map((row) => ({
      id: row.id,
      userId: row.userId,
      userName: row.user.name,
      userEmail: row.user.email,
      provider: "MERCADO_PAGO",
      planKey: row.planKey as "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE",
      amountCents: row.amountCents,
      status: row.status as "PENDING" | "APPROVED" | "REJECTED" | "CANCELED",
      externalReference: row.externalReference,
      providerCheckoutId: row.providerCheckoutId,
      createdAt: row.createdAt,
      paidAt: row.paidAt
    }));

    return {
      monthLabel,
      receivedCentsInMonth: approvedMonthAggregate._sum.amountCents ?? 0,
      approvedTransactionsInMonth,
      pendingTransactionsInMonth,
      rejectedTransactionsInMonth,
      canceledTransactionsInMonth,
      buyersInMonth: buyersInMonthGroups.length,
      approvalRatePercent,
      topPlansThisMonth,
      recentTransactions
    };
  } catch (error) {
    if (isMissingTableError(error)) {
      return {
        monthLabel,
        receivedCentsInMonth: 0,
        approvedTransactionsInMonth: 0,
        pendingTransactionsInMonth: 0,
        rejectedTransactionsInMonth: 0,
        canceledTransactionsInMonth: 0,
        buyersInMonth: 0,
        approvalRatePercent: 0,
        topPlansThisMonth: [],
        recentTransactions: []
      };
    }

    throw error;
  }
}

export async function getAdminConsoleData() {
  await ensureBasePlansAndSettings();

  const [plans, siteSettings, radarMetrics, radarDigest, billing, users] = await Promise.all([
    getAllPlansForAdmin(),
    getSiteSettings(),
    getAdminRadarMetrics(),
    getAdminRadarDigestMetrics(),
    getAdminBillingOverview(),
    prisma.user.findMany({
      orderBy: {
        createdAt: "asc"
      },
      include: {
        subscriptions: {
          where: {
            status: {
              in: ["ACTIVE", "TRIALING"]
            }
          },
          include: {
            plan: true
          },
          orderBy: {
            currentPeriodEnd: "desc"
          },
          take: 1
        },
        _count: {
          select: {
            analyses: true
          }
        }
      }
    })
  ]);

  return {
    plans,
    siteSettings,
    radarMetrics,
    radarDigest,
    billing,
    users: users.map((user) => {
      const subscription = user.subscriptions[0] ?? null;

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
        analysesCount: user._count.analyses,
        subscription: subscription
          ? {
              id: subscription.id,
              planKey: subscription.plan.key,
              planName: subscription.plan.name,
              status: subscription.status,
              currentPeriodEnd: subscription.currentPeriodEnd
            }
          : null
      };
    })
  };
}

export async function updatePlanById(
  id: string,
  input: {
    name: string;
    description: string;
    priceMonthlyCents: number;
    analysesPerMonth: number;
    aiEnabled: boolean;
    exportEnabled: boolean;
    prioritySupport: boolean;
    teamSeats: number;
    displayOrder: number;
    isActive: boolean;
  }
) {
  return prisma.plan.update({
    where: {
      id
    },
    data: {
      name: input.name,
      description: input.description,
      priceMonthlyCents: input.priceMonthlyCents,
      analysesPerMonth: input.analysesPerMonth,
      aiEnabled: input.aiEnabled,
      exportEnabled: input.exportEnabled,
      prioritySupport: input.prioritySupport,
      teamSeats: input.teamSeats,
      displayOrder: input.displayOrder,
      isActive: input.isActive
    }
  });
}

export async function updateAdminSiteSettings(input: {
  marketingHeroTitle: string;
  marketingHeroSubtitle: string;
  pricingFootnote: string;
  marketingHighlights: string[];
  aiProvider: RuntimeAiProvider;
}) {
  await Promise.all(
    Object.entries(input).map(([key, value]) =>
      prisma.siteSetting.upsert({
        where: {
          key
        },
        create: {
          key,
          value: value as Prisma.InputJsonValue
        },
        update: {
          value: value as Prisma.InputJsonValue
        }
      })
    )
  );

  clearRuntimeAiProviderCache();

  return getSiteSettings();
}

export async function updateUserAccess(input: {
  userId: string;
  role: UserRole;
  planKey: PlanKey;
}) {
  const user = await prisma.user.update({
    where: {
      id: input.userId
    },
    data: {
      role: input.role
    }
  });

  const subscription = await changeUserPlan(input.userId, input.planKey);

  return {
    user,
    subscription
  };
}
