import { prisma } from "@/server/infra/database/db";
import { serverEnv } from "@/server/config/env";
import { getAdminBillingOverview } from "@/server/admin/admin-service";
import { getAiOrchestrationMetrics } from "@/server/services/ai/ai-orchestration-metrics";
import {
  getRuntimeAiProvider,
  isRuntimeAiProviderRunnable
} from "@/server/services/ai/ai-provider-config";
import { getSiteSettings } from "@/server/billing/plan-service";
import { unstable_cache } from "next/cache";
import { parseAnalysisSnapshot } from "@/lib/analysis-snapshot";

// Admin list queries are expensive (400–600 rows with joins) and change infrequently.
// Cache for 60 seconds to avoid hammering the database on every admin panel refresh.
const ADMIN_LIST_CACHE_TTL_SECONDS = 60;

export const listAdminCompanies = unstable_cache(
  async function _listAdminCompanies() {
  const profiles = await prisma.userBusinessProfile.findMany({
    orderBy: {
      updatedAt: "desc"
    },
    take: 500,
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });

    return profiles.map((profile) => ({
      id: profile.id,
      cnpj: profile.cnpj,
      companyName: profile.companyName,
      tradeName: profile.tradeName,
      primaryCnaeCode: profile.primaryCnaeCode,
      primaryCnaeDescription: profile.primaryCnaeDescription,
      secondaryCnaeCodes: profile.secondaryCnaeCodes,
      secondaryCnaeDescriptions: profile.secondaryCnaeDescriptions,
      keywordHints: profile.keywordHints,
      user: profile.user,
      updatedAt: profile.updatedAt
    }));
  },
  ["admin-companies-list"],
  { revalidate: ADMIN_LIST_CACHE_TTL_SECONDS }
);

export const listAdminSubscriptions = unstable_cache(
  async function _listAdminSubscriptions() {
  const subscriptions = await prisma.userSubscription.findMany({
    orderBy: {
      updatedAt: "desc"
    },
    take: 600,
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      plan: {
        select: {
          key: true,
          name: true,
          priceMonthlyCents: true
        }
      }
    }
  });

  return subscriptions;
  },
  ["admin-subscriptions-list"],
  { revalidate: ADMIN_LIST_CACHE_TTL_SECONDS }
);

export async function getAdminEditaisOperationalSnapshot() {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    total,
    open,
    pendingReview,
    completed,
    highRisk,
    withoutPipelineStage,
    updated24h,
    docsTotal,
    docsPending,
    docsExtracted,
    docsFailed,
    docsManualReview,
    docsUnreadable,
    stageCountsRaw
  ] = await Promise.all([
    prisma.analysis.count({ where: { kind: "OPPORTUNITY_SCOUT" } }),
    prisma.analysis.count({ where: { kind: "OPPORTUNITY_SCOUT", status: "OPEN" } }),
    prisma.analysis.count({ where: { kind: "OPPORTUNITY_SCOUT", status: "PENDING_REVIEW" } }),
    prisma.analysis.count({ where: { kind: "OPPORTUNITY_SCOUT", status: "COMPLETED" } }),
    prisma.analysis.count({ where: { kind: "OPPORTUNITY_SCOUT", overallRisk: "HIGH" } }),
    prisma.analysis.count({ where: { kind: "OPPORTUNITY_SCOUT", opportunityPipelineStage: null } }),
    prisma.analysis.count({ where: { kind: "OPPORTUNITY_SCOUT", updatedAt: { gte: since24h } } }),
    prisma.uploadedDocument.count({ where: { analysis: { kind: "OPPORTUNITY_SCOUT" } } }),
    prisma.uploadedDocument.count({
      where: {
        analysis: { kind: "OPPORTUNITY_SCOUT" },
        extractionStatus: "PENDING"
      }
    }),
    prisma.uploadedDocument.count({
      where: {
        analysis: { kind: "OPPORTUNITY_SCOUT" },
        extractionStatus: "EXTRACTED"
      }
    }),
    prisma.uploadedDocument.count({
      where: {
        analysis: { kind: "OPPORTUNITY_SCOUT" },
        extractionStatus: "FAILED"
      }
    }),
    prisma.uploadedDocument.count({
      where: {
        analysis: { kind: "OPPORTUNITY_SCOUT" },
        extractionStatus: "MANUAL_REVIEW"
      }
    }),
    prisma.uploadedDocument.count({
      where: {
        analysis: { kind: "OPPORTUNITY_SCOUT" },
        unreadable: true
      }
    }),
    prisma.analysis.groupBy({
      by: ["opportunityPipelineStage"],
      where: { kind: "OPPORTUNITY_SCOUT" },
      _count: { _all: true }
    })
  ]);

  const stageCounts = stageCountsRaw
    .map((item) => ({
      stage: item.opportunityPipelineStage ?? "SEM_ETAPA",
      count: item._count._all
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totals: {
      total,
      open,
      pendingReview,
      completed,
      highRisk,
      withoutPipelineStage,
      updated24h
    },
    documents: {
      docsTotal,
      docsPending,
      docsExtracted,
      docsFailed,
      docsManualReview,
      docsUnreadable
    },
    stageCounts
  };
}

export async function listAdminAiAnalyses() {
  const [recentReports, assistantMessages, chatMessages] = await Promise.all([
    prisma.analysisSnapshot.findMany({
      orderBy: {
        updatedAt: "desc"
      },
      take: 300,
      include: {
        analysis: {
          select: {
            id: true,
            kind: true,
            caseName: true,
            agency: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true
              }
            }
          }
        }
      }
    }),
    prisma.analysisAssistantMessage.count(),
    prisma.chatMessage.count()
  ]);

  const analysisQualityMetrics = recentReports.reduce(
    (accumulator, report) => {
      const parsedSnapshot = parseAnalysisSnapshot(report.contentSnapshot);
      const quality = parsedSnapshot?.snapshotKind === "OPPORTUNITY_SCOUT"
        ? parsedSnapshot.opportunity?.analysisQuality
        : null;

      if (!quality) {
        return accumulator;
      }

      accumulator.totalWithQuality += 1;
      accumulator.criticalDivergences += quality.criticalDivergences;
      accumulator.missingCriticalFields += quality.missingCriticalFields;

      if (!quality.publishReady) {
        accumulator.blockedReports += 1;
      }

      return accumulator;
    },
    {
      totalWithQuality: 0,
      blockedReports: 0,
      criticalDivergences: 0,
      missingCriticalFields: 0
    }
  );

  const blockedRatePercent =
    analysisQualityMetrics.totalWithQuality > 0
      ? Number(
          (
            (analysisQualityMetrics.blockedReports / analysisQualityMetrics.totalWithQuality) *
            100
          ).toFixed(1)
        )
      : 0;

  return {
    recentReports,
    assistantMessages,
    chatMessages,
    qualityOverview: {
      ...analysisQualityMetrics,
      blockedRatePercent
    },
    orchestration: getAiOrchestrationMetrics()
  };
}

export async function getAdminAiRuntimeSnapshot() {
  const [runtimeProvider, settings] = await Promise.all([
    getRuntimeAiProvider(),
    getSiteSettings()
  ]);

  return {
    runtimeProvider,
    providerConfigured: {
      openai: isRuntimeAiProviderRunnable("openai"),
      deepseek: isRuntimeAiProviderRunnable("deepseek"),
      groq: isRuntimeAiProviderRunnable("groq"),
      gemini: isRuntimeAiProviderRunnable("gemini"),
      ollama: isRuntimeAiProviderRunnable("ollama")
    },
    settingProvider:
      settings.aiProvider === "openai" ||
      settings.aiProvider === "deepseek" ||
      settings.aiProvider === "groq" ||
      settings.aiProvider === "gemini" ||
      settings.aiProvider === "ollama"
        ? settings.aiProvider
        : null
  };
}

export async function getAdminMonitoringSnapshot() {
  const [connections, items, events7d, failedDeliveries7d] = await Promise.all([
    prisma.monitoringConnection.count(),
    prisma.monitoringItem.count(),
    prisma.monitoringEvent.count({
      where: {
        detectedAt: {
          gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
        }
      }
    }),
    prisma.monitoringAlertDelivery.count({
      where: {
        createdAt: {
          gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
        },
        status: "FAILED"
      }
    })
  ]);

  return {
    connections,
    items,
    events7d,
    failedDeliveries7d
  };
}

export async function getAdminUsageSnapshot() {
  const now = Date.now();
  const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const since30d = new Date(now - 30 * 24 * 60 * 60 * 1000);

  const [
    usersTotal,
    usersActive7d,
    usersNew7d,
    usersNew30d,
    logins7d,
    analysesTotal,
    analyses30d,
    monitoringItems,
    botsEnabled,
    alerts30d
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({
      where: {
        sessions: {
          some: {
            updatedAt: {
              gte: since7d
            }
          }
        }
      }
    }),
    prisma.user.count({
      where: {
        createdAt: {
          gte: since7d
        }
      }
    }),
    prisma.user.count({
      where: {
        createdAt: {
          gte: since30d
        }
      }
    }),
    prisma.userSession.count({
      where: {
        updatedAt: {
          gte: since7d
        }
      }
    }),
    prisma.analysis.count(),
    prisma.analysis.count({
      where: {
        createdAt: {
          gte: since30d
        }
      }
    }),
    prisma.monitoringItem.count(),
    prisma.opportunityBidProfile.count({
      where: {
        isEnabled: true
      }
    }),
    prisma.monitoringAlertDelivery.count({
      where: {
        createdAt: {
          gte: since30d
        }
      }
    })
  ]);

  return {
    usersTotal,
    usersActive7d,
    usersNew7d,
    usersNew30d,
    logins7d,
    analysesTotal,
    analyses30d,
    monitoringItems,
    botsEnabled,
    alerts30d
  };
}

export async function getAdminMonetizationSnapshot() {
  const [billing, active, trials, activeSubscriptions] = await Promise.all([
    getAdminBillingOverview(),
    prisma.userSubscription.count({
      where: {
        status: "ACTIVE"
      }
    }),
    prisma.userSubscription.count({
      where: {
        status: "TRIALING"
      }
    }),
    prisma.userSubscription.findMany({
      where: {
        status: "ACTIVE"
      },
      select: {
        amountCents: true,
        plan: {
          select: {
            priceMonthlyCents: true
          }
        }
      }
    })
  ]);

  const mrrCents = activeSubscriptions.reduce(
    (total, subscription) => total + (subscription.amountCents ?? subscription.plan.priceMonthlyCents),
    0
  );

  return {
    billing,
    active,
    trials,
    mrrCents
  };
}

export const listAdminMonitoringItems = unstable_cache(
  async function _listAdminMonitoringItems() {
    return prisma.monitoringItem.findMany({
      orderBy: {
        updatedAt: "desc"
      },
      take: 400,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        portalConnection: {
          select: {
            id: true,
            provider: true,
            status: true,
            portal: true
          }
        }
      }
    });
  },
  ["admin-monitoring-items-list"],
  { revalidate: ADMIN_LIST_CACHE_TTL_SECONDS }
);

export async function listAdminBiddingBots() {
  return prisma.opportunityBidProfile.findMany({
    orderBy: {
      updatedAt: "desc"
    },
    take: 400,
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      },
      analysis: {
        select: {
          id: true,
          caseName: true,
          agency: true,
          editalNumber: true
        }
      }
    }
  });
}

export async function getAdminIntegrationsSnapshot() {
  const [
    webhooks,
    failedWebhooks,
    radarIndexTotalRows,
    radarIndexCaptured24h,
    radarIndexNormalizationCoverage,
    radarIndexSourceBreakdown,
    radarPncpRateLimited24h
  ] = await Promise.all([
    prisma.billingWebhookEvent.count(),
    prisma.billingWebhookEvent.count({
      where: {
        processedAt: null
      }
    }),
    prisma.radarOpportunityIndex.count(),
    prisma.radarOpportunityIndex.count({
      where: {
        sourceCapturedAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
        }
      }
    }),
    prisma.radarOpportunityIndex.count({
      where: {
        agencyNormalized: {
          not: null
        },
        cityNormalized: {
          not: null
        },
        modalidadeNormalized: {
          not: null
        }
      }
    }),
    prisma.radarOpportunityIndex.groupBy({
      by: ["sourceKind"],
      _count: {
        sourceKind: true
      }
    }),
    prisma.radarSearchLog.count({
      where: {
        createdAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
        },
        errorCode: "RADAR_PNCP_RATE_LIMITED"
      }
    })
  ]);
  const normalizationCoveragePercent =
    radarIndexTotalRows > 0
      ? Number(((radarIndexNormalizationCoverage / radarIndexTotalRows) * 100).toFixed(1))
      : 0;

  return {
    billingProvider: serverEnv.billingProvider,
    asaasConfigured: Boolean(serverEnv.asaasApiKey && serverEnv.asaasWebhookToken),
    stripeEnabled: serverEnv.STRIPE_CHECKOUT_ENABLED,
    stripeKeyConfigured: Boolean(serverEnv.stripeSecretKey && serverEnv.stripePublishableKey),
    groqConfigured: Boolean(serverEnv.groqApiKey),
    geminiConfigured: Boolean(serverEnv.geminiApiKey),
    openaiConfigured: Boolean(serverEnv.openaiApiKey),
    deepseekConfigured: Boolean(serverEnv.deepseekApiKey),
    ollamaConfigured: Boolean(serverEnv.OLLAMA_BASE_URL),
    monitoringEnabled: serverEnv.MONITORING_V2_ENABLED,
    radarIndexTotalRows,
    radarIndexCaptured24h,
    radarIndexNormalizationCoverage,
    radarIndexNormalizationCoveragePercent: normalizationCoveragePercent,
    radarPncpRateLimited24h,
    radarIndexSourceBreakdown: radarIndexSourceBreakdown.map((item) => ({
      sourceKind: item.sourceKind ?? "unknown",
      count: item._count.sourceKind
    })),
    webhooks,
    failedWebhooks
  };
}

export async function getAdminSettingsSnapshot() {
  const settings = await prisma.siteSetting.findMany({
    orderBy: {
      key: "asc"
    },
    take: 300
  });

  return {
    totalSettings: settings.length,
    settings
  };
}
