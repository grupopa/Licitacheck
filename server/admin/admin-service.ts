import { Prisma, type BillingCheckoutStatus, type PlanKey, type UserRole } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import {
  changeUserPlan,
  ensureBasePlansAndSettings,
  ensureUserSubscription,
  getAllPlansForAdmin,
  getSiteSettings
} from "@/server/billing/plan-service";
import { hashPassword } from "@/server/auth/password";
import {
  findUsersByInsensitiveEmail,
  normalizeEmailAddress
} from "@/server/auth/email-address";
import { ensureRegistrationConsents } from "@/server/services/privacy/privacy-service";
import {
  clearRuntimeAiProviderCache,
  type RuntimeAiProvider
} from "@/server/services/ai/ai-provider-config";
import type { AdminPermissionKey } from "@/lib/admin-permissions";
import {
  getAiOrchestrationMetrics
} from "@/server/services/ai/ai-orchestration-metrics";
import {
  getAdminDocumentValiditySummary,
  type AdminDocumentValiditySummary
} from "@/server/services/compliance/document-validity-service";
import {
  getAdminPermissionSet,
  getAllAdminPermissions,
  updateAdminPermissions
} from "@/server/admin/admin-permission-service";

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
  p95LatencyMs: number | null;
  cacheHitRatePercent: number;
  mostUsedSource: string | null;
  sourceBreakdown: RadarSearchSourceMetric[];
  recentLogs: RadarSearchLogSnapshot[];
};

export type AdminMonitoringChannelMetric = {
  channel: "INAPP" | "EMAIL" | "WHATSAPP";
  sent: number;
  failed: number;
  failureRatePercent: number;
};

export type AdminMonitoringMetrics = {
  windowDays: number;
  totalEvents: number;
  highSeverityEvents: number;
  unreadEvents: number;
  deliveredSent: number;
  deliveredFailed: number;
  deliveryFailureRatePercent: number;
  channelBreakdown: AdminMonitoringChannelMetric[];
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

export type AdminSaasReadinessStep = {
  key:
    | "verified_email"
    | "cnpj_synced"
    | "radar_preferences"
    | "first_analysis"
    | "monitoring_active"
    | "digest_enabled";
  label: string;
  users: number;
  percentOfCustomers: number;
  conversionFromPreviousPercent: number | null;
};

export type AdminSaasReadinessMetrics = {
  customers: number;
  activeSubscriptions: number;
  verifiedEmails: number;
  withCnpjProfile: number;
  withRadarPreferences: number;
  withFirstAnalysis: number;
  withMonitoringSetup: number;
  withDigestEnabled: number;
  fullyActivated: number;
  fullyActivatedPercent: number;
  funnel: AdminSaasReadinessStep[];
};

export type AdminBillingTransaction = {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  provider: "ASAAS" | "MERCADO_PAGO" | "STRIPE";
  planKey: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  amountCents: number;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELED";
  externalReference: string;
  providerCheckoutId: string | null;
  billingCycle: "monthly" | "annual" | null;
  paymentMethod: "credit_card" | "pix" | "boleto" | null;
  providerCustomerId: string | null;
  providerPaymentId: string | null;
  providerSubscriptionId: string | null;
  providerInvoiceUrl: string | null;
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

export type AdminAiOrchestrationMetrics = ReturnType<typeof getAiOrchestrationMetrics>;
export type AdminDocumentValidityMetrics = AdminDocumentValiditySummary;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export type AdminPortalUser = {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  lastSessionAt: Date | null;
  analysesCount: number;
  permissions: AdminPermissionKey[];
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

function toPercent(value: number, total: number) {
  if (!Number.isFinite(value) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }

  return Number(((value / total) * 100).toFixed(2));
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
    p95LatencyMs: null,
    cacheHitRatePercent: 0,
    mostUsedSource: null,
    sourceBreakdown: [
      { source: "route-memory-cache", count: 0, sharePercent: 0 },
      { source: "route-shared-cache", count: 0, sharePercent: 0 },
      { source: "route-persistent-cache", count: 0, sharePercent: 0 },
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
    const sortedLatencyValues = [...latencyValues].sort((left, right) => left - right);
    const p95LatencyMs =
      sortedLatencyValues.length > 0
        ? sortedLatencyValues[Math.min(sortedLatencyValues.length - 1, Math.ceil(sortedLatencyValues.length * 0.95) - 1)]
        : null;

    const sourceCounts = new Map<string, number>();
    for (const item of windowLogs) {
      const key = item.source || "unknown";
      sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1);
    }

    const sourceOrder = [
      "route-memory-cache",
      "route-shared-cache",
      "route-persistent-cache",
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
    const cacheHits = [...sourceCounts.entries()]
      .filter(([source]) => source.includes("cache"))
      .reduce((total, [, count]) => total + count, 0);

    return {
      windowDays,
      totalSearches,
      successfulSearches,
      failedSearches,
      errorRatePercent,
      averageLatencyMs,
      p95LatencyMs,
      cacheHitRatePercent: toPercent(cacheHits, totalSearches),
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

async function getAdminMonitoringMetrics(): Promise<AdminMonitoringMetrics> {
  const windowDays = 14;
  const now = Date.now();
  const since = new Date(now - windowDays * 24 * 60 * 60 * 1000);
  const monitoringChannels = ["INAPP", "EMAIL", "WHATSAPP"] as const;
  const emptyBreakdown: AdminMonitoringChannelMetric[] = [
    {
      channel: "INAPP",
      sent: 0,
      failed: 0,
      failureRatePercent: 0
    },
    {
      channel: "EMAIL",
      sent: 0,
      failed: 0,
      failureRatePercent: 0
    },
    {
      channel: "WHATSAPP",
      sent: 0,
      failed: 0,
      failureRatePercent: 0
    }
  ];

  try {
    const [totalEvents, highSeverityEvents, unreadEvents, deliveryByChannelAndStatus] =
      await Promise.all([
        prisma.monitoringEvent.count({
          where: {
            detectedAt: {
              gte: since
            }
          }
        }),
        prisma.monitoringEvent.count({
          where: {
            detectedAt: {
              gte: since
            },
            severity: {
              in: ["HIGH", "CRITICAL"]
            }
          }
        }),
        prisma.monitoringEvent.count({
          where: {
            detectedAt: {
              gte: since
            },
            readAt: null
          }
        }),
        prisma.monitoringAlertDelivery.groupBy({
          by: ["channel", "status"],
          where: {
            createdAt: {
              gte: since
            },
            status: {
              in: ["SENT", "FAILED"]
            }
          },
          _count: {
            _all: true
          }
        })
      ]);

    const sentByChannel = new Map<AdminMonitoringChannelMetric["channel"], number>([
      ["INAPP", 0],
      ["EMAIL", 0],
      ["WHATSAPP", 0]
    ]);
    const failedByChannel = new Map<AdminMonitoringChannelMetric["channel"], number>([
      ["INAPP", 0],
      ["EMAIL", 0],
      ["WHATSAPP", 0]
    ]);

    for (const item of deliveryByChannelAndStatus) {
      const channel = item.channel as AdminMonitoringChannelMetric["channel"];

      if (item.status === "SENT") {
        sentByChannel.set(channel, (sentByChannel.get(channel) ?? 0) + item._count._all);
      } else if (item.status === "FAILED") {
        failedByChannel.set(channel, (failedByChannel.get(channel) ?? 0) + item._count._all);
      }
    }

    const channelBreakdown: AdminMonitoringChannelMetric[] = monitoringChannels.map((channel) => {
        const sent = sentByChannel.get(channel) ?? 0;
        const failed = failedByChannel.get(channel) ?? 0;
        const total = sent + failed;
        const failureRatePercent = total > 0 ? Number(((failed / total) * 100).toFixed(2)) : 0;

        return {
          channel,
          sent,
          failed,
          failureRatePercent
        };
      });

    const deliveredSent = channelBreakdown.reduce((total, item) => total + item.sent, 0);
    const deliveredFailed = channelBreakdown.reduce((total, item) => total + item.failed, 0);
    const deliveryFailureRatePercent =
      deliveredSent + deliveredFailed > 0
        ? Number(((deliveredFailed / (deliveredSent + deliveredFailed)) * 100).toFixed(2))
        : 0;

    return {
      windowDays,
      totalEvents,
      highSeverityEvents,
      unreadEvents,
      deliveredSent,
      deliveredFailed,
      deliveryFailureRatePercent,
      channelBreakdown
    };
  } catch (error) {
    if (isMissingTableError(error)) {
      return {
        windowDays,
        totalEvents: 0,
        highSeverityEvents: 0,
        unreadEvents: 0,
        deliveredSent: 0,
        deliveredFailed: 0,
        deliveryFailureRatePercent: 0,
        channelBreakdown: emptyBreakdown
      };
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
              email: true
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

export async function getAdminRadarDigestSnapshot(): Promise<AdminRadarDigestMetrics> {
  return getAdminRadarDigestMetrics();
}

async function getAdminSaasReadinessMetrics(): Promise<AdminSaasReadinessMetrics> {
  const emptyFunnel: AdminSaasReadinessStep[] = [
    {
      key: "verified_email",
      label: "Email verificado",
      users: 0,
      percentOfCustomers: 0,
      conversionFromPreviousPercent: null
    },
    {
      key: "cnpj_synced",
      label: "CNPJ sincronizado",
      users: 0,
      percentOfCustomers: 0,
      conversionFromPreviousPercent: 0
    },
    {
      key: "radar_preferences",
      label: "Preferencias do Radar",
      users: 0,
      percentOfCustomers: 0,
      conversionFromPreviousPercent: 0
    },
    {
      key: "first_analysis",
      label: "Primeira analise",
      users: 0,
      percentOfCustomers: 0,
      conversionFromPreviousPercent: 0
    },
    {
      key: "monitoring_active",
      label: "Monitoramento ativo",
      users: 0,
      percentOfCustomers: 0,
      conversionFromPreviousPercent: 0
    },
    {
      key: "digest_enabled",
      label: "Digest semanal ativo",
      users: 0,
      percentOfCustomers: 0,
      conversionFromPreviousPercent: 0
    }
  ];
  const empty: AdminSaasReadinessMetrics = {
    customers: 0,
    activeSubscriptions: 0,
    verifiedEmails: 0,
    withCnpjProfile: 0,
    withRadarPreferences: 0,
    withFirstAnalysis: 0,
    withMonitoringSetup: 0,
    withDigestEnabled: 0,
    fullyActivated: 0,
    fullyActivatedPercent: 0,
    funnel: emptyFunnel
  };

  try {
    const customers = await prisma.user.findMany({
      where: {
        role: "CUSTOMER"
      },
      select: {
        id: true,
        emailVerifiedAt: true,
        subscriptions: {
          where: {
            status: {
              in: ["ACTIVE", "TRIALING"]
            }
          },
          select: {
            id: true
          },
          take: 1
        },
        radarPreference: {
          select: {
            keywords: true,
            ufs: true,
            modalities: true,
            city: true
          }
        },
        businessProfile: {
          select: {
            cnpj: true,
            lastCnpjSyncAt: true,
            opportunityDigestEnabled: true
          }
        },
        _count: {
          select: {
            analyses: true,
            monitoringConnections: true,
            monitoringItems: true
          }
        }
      }
    });

    type CustomerReadinessState = {
      hasActiveSubscription: boolean;
      hasVerifiedEmail: boolean;
      hasCnpjProfile: boolean;
      hasCnpjSynced: boolean;
      hasRadarPreferences: boolean;
      hasFirstAnalysis: boolean;
      hasMonitoringSetup: boolean;
      hasDigestEnabled: boolean;
    };

    const readinessByCustomer: CustomerReadinessState[] = customers.map((customer) => {
      const profile = customer.businessProfile;
      const preference = customer.radarPreference;
      const hasCnpjProfile = Boolean(profile?.cnpj?.trim().length);
      const preferenceKeywords = preference?.keywords?.trim() ?? "";
      const preferenceCity = preference?.city?.trim() ?? "";
      const preferenceUfs = preference?.ufs ?? [];
      const preferenceModalities = preference?.modalities ?? [];
      const hasRadarPreferences =
        preferenceKeywords.length > 0 ||
        preferenceUfs.length > 0 ||
        preferenceModalities.length > 0 ||
        preferenceCity.length > 0;

      return {
        hasActiveSubscription: customer.subscriptions.length > 0,
        hasVerifiedEmail: customer.emailVerifiedAt != null,
        hasCnpjProfile,
        hasCnpjSynced: hasCnpjProfile && profile?.lastCnpjSyncAt != null,
        hasRadarPreferences,
        hasFirstAnalysis: customer._count.analyses > 0,
        hasMonitoringSetup:
          customer._count.monitoringConnections > 0 && customer._count.monitoringItems > 0,
        hasDigestEnabled: profile?.opportunityDigestEnabled === true
      };
    });

    const totalCustomers = readinessByCustomer.length;
    const activeSubscriptions = readinessByCustomer.filter((item) => item.hasActiveSubscription).length;
    const verifiedEmails = readinessByCustomer.filter((item) => item.hasVerifiedEmail).length;
    const withCnpjProfile = readinessByCustomer.filter((item) => item.hasCnpjProfile).length;
    const withRadarPreferences = readinessByCustomer.filter((item) => item.hasRadarPreferences).length;
    const withFirstAnalysis = readinessByCustomer.filter((item) => item.hasFirstAnalysis).length;
    const withMonitoringSetup = readinessByCustomer.filter((item) => item.hasMonitoringSetup).length;
    const withDigestEnabled = readinessByCustomer.filter((item) => item.hasDigestEnabled).length;

    const funnelDefinitions: Array<{
      key: AdminSaasReadinessStep["key"];
      label: string;
      predicate: (state: CustomerReadinessState) => boolean;
    }> = [
      {
        key: "verified_email",
        label: "Email verificado",
        predicate: (state) => state.hasVerifiedEmail
      },
      {
        key: "cnpj_synced",
        label: "CNPJ sincronizado",
        predicate: (state) => state.hasCnpjSynced
      },
      {
        key: "radar_preferences",
        label: "Preferencias do Radar",
        predicate: (state) => state.hasRadarPreferences
      },
      {
        key: "first_analysis",
        label: "Primeira analise",
        predicate: (state) => state.hasFirstAnalysis
      },
      {
        key: "monitoring_active",
        label: "Monitoramento ativo",
        predicate: (state) => state.hasMonitoringSetup
      },
      {
        key: "digest_enabled",
        label: "Digest semanal ativo",
        predicate: (state) => state.hasDigestEnabled
      }
    ];

    let eligibleStates = readinessByCustomer;
    let previousStepUsers: number | null = null;
    const funnel = funnelDefinitions.map((definition) => {
      eligibleStates = eligibleStates.filter((state) => definition.predicate(state));
      const users = eligibleStates.length;
      const conversionFromPreviousPercent =
        previousStepUsers == null ? null : toPercent(users, previousStepUsers);
      previousStepUsers = users;

      return {
        key: definition.key,
        label: definition.label,
        users,
        percentOfCustomers: toPercent(users, totalCustomers),
        conversionFromPreviousPercent
      };
    });

    const fullyActivated = funnel[funnel.length - 1]?.users ?? 0;

    return {
      customers: totalCustomers,
      activeSubscriptions,
      verifiedEmails,
      withCnpjProfile,
      withRadarPreferences,
      withFirstAnalysis,
      withMonitoringSetup,
      withDigestEnabled,
      fullyActivated,
      fullyActivatedPercent: toPercent(fullyActivated, totalCustomers),
      funnel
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

    const recentTransactions: AdminBillingTransaction[] = recentTransactionsRaw.map((row) => {
      const metadata = isRecord(row.metadata) ? row.metadata : {};
      const billingCycle = asTrimmedString(metadata.billingCycle);
      const paymentMethod = asTrimmedString(metadata.paymentMethod);

      return {
        id: row.id,
        userId: row.userId,
        userName: row.user.name,
        userEmail: row.user.email,
        provider: row.provider as "ASAAS" | "MERCADO_PAGO" | "STRIPE",
        planKey: row.planKey as "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE",
        amountCents: row.amountCents,
        status: row.status as "PENDING" | "APPROVED" | "REJECTED" | "CANCELED",
        externalReference: row.externalReference,
        providerCheckoutId: row.providerCheckoutId,
        billingCycle: billingCycle === "annual" || billingCycle === "monthly" ? billingCycle : null,
        paymentMethod:
          paymentMethod === "credit_card" || paymentMethod === "pix" || paymentMethod === "boleto"
            ? paymentMethod
            : null,
        providerCustomerId:
          asTrimmedString(metadata.asaasCustomerId) ?? asTrimmedString(metadata.stripeCustomerId),
        providerPaymentId:
          asTrimmedString(metadata.asaasPaymentId) ?? asTrimmedString(metadata.stripePaymentIntentId),
        providerSubscriptionId:
          asTrimmedString(metadata.asaasSubscriptionId) ??
          asTrimmedString(metadata.stripeSubscriptionId),
        providerInvoiceUrl: asTrimmedString(metadata.providerInvoiceUrl),
        createdAt: row.createdAt,
        paidAt: row.paidAt
      };
    });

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

  const [
    plans,
    siteSettings,
    radarMetrics,
    monitoringMetrics,
    documentValidityMetrics,
    radarDigest,
    saasReadiness,
    billing,
    users,
    aiOrchestrationMetrics
  ] = await Promise.all([
    getAllPlansForAdmin(),
    getSiteSettings(),
    getAdminRadarMetrics(),
    getAdminMonitoringMetrics(),
    getAdminDocumentValiditySummary(),
    getAdminRadarDigestMetrics(),
    getAdminSaasReadinessMetrics(),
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
    }),
    Promise.resolve(getAiOrchestrationMetrics())
  ]);

  return {
    plans,
    siteSettings,
    radarMetrics,
    monitoringMetrics,
    documentValidityMetrics,
    radarDigest,
    saasReadiness,
    aiOrchestrationMetrics,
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

export async function listAdminPortalUsers(): Promise<AdminPortalUser[]> {
  const admins = await prisma.user.findMany({
    where: {
      role: "ADMIN"
    },
    orderBy: {
      createdAt: "desc"
    },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      _count: {
        select: {
          analyses: true
        }
      }
    }
  });

  if (admins.length === 0) {
    return [];
  }

  const lastSessions = await prisma.userSession.groupBy({
    by: ["userId"],
    where: {
      userId: {
        in: admins.map((admin) => admin.id)
      }
    },
    _max: {
      createdAt: true
    }
  });

  const sessionByUserId = new Map<string, Date | null>();

  for (const item of lastSessions) {
    sessionByUserId.set(item.userId, item._max.createdAt ?? null);
  }

  const permissionsByUserId = new Map<string, AdminPermissionKey[]>();
  await Promise.all(
    admins.map(async (admin) => {
      const permissionSet = await getAdminPermissionSet(admin.id);
      permissionsByUserId.set(admin.id, [...permissionSet.values()]);
    })
  );

  return admins.map((admin) => ({
    id: admin.id,
    name: admin.name,
    email: admin.email,
    createdAt: admin.createdAt,
    lastSessionAt: sessionByUserId.get(admin.id) ?? null,
    analysesCount: admin._count.analyses,
    permissions: permissionsByUserId.get(admin.id) ?? [...getAllAdminPermissions()]
  }));
}

export async function createAdminPortalUser(input: {
  name: string;
  email: string;
  password: string;
  permissions: AdminPermissionKey[];
  creatorIpAddress?: string | null;
  creatorUserAgent?: string | null;
}) {
  const normalizedEmail = normalizeEmailAddress(input.email);
  const existingUsers = await findUsersByInsensitiveEmail({
    email: normalizedEmail,
    take: 2
  });

  if (existingUsers.length > 1) {
    throw new AppError({
      message:
        "Conflito de identidade de e-mail detectado. Corrija os registros antes de criar novo admin.",
      code: "EMAIL_IDENTITY_CONFLICT",
      statusCode: 409,
      exposeMessage: true
    });
  }

  if (existingUsers.length === 1) {
    throw new AppError({
      message: "Este e-mail já está cadastrado. Use outro endereço.",
      code: "ADMIN_EMAIL_ALREADY_EXISTS",
      statusCode: 409,
      exposeMessage: true
    });
  }

  await ensureBasePlansAndSettings();

  const passwordHash = await hashPassword(input.password);
  const user = await prisma.user.create({
    data: {
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: "ADMIN",
      emailVerifiedAt: new Date()
    }
  });

  await ensureUserSubscription(user.id, "ENTERPRISE");
  await ensureRegistrationConsents({
    userId: user.id,
    acceptTerms: true,
    acceptPrivacyPolicy: true,
    source: "admin-portal",
    ipAddress: input.creatorIpAddress,
    userAgent: input.creatorUserAgent
  });

  await updateAdminPermissions({
    userId: user.id,
    permissions: input.permissions
  });

  return user;
}

export async function updateAdminPortalUserPermissions(input: {
  userId: string;
  permissions: AdminPermissionKey[];
}) {
  const user = await prisma.user.findUnique({
    where: {
      id: input.userId
    },
    select: {
      id: true,
      role: true
    }
  });

  if (!user || user.role !== "ADMIN") {
    throw new AppError({
      message: "Usuário administrativo não encontrado.",
      code: "ADMIN_USER_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  await updateAdminPermissions({
    userId: user.id,
    permissions: input.permissions
  });

  const permissionSet = await getAdminPermissionSet(user.id);
  return [...permissionSet.values()];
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
