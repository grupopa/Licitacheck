import { prisma } from "@/server/db";
import { serverEnv } from "@/server/config/env";
import { getAdminBillingOverview } from "@/server/admin/admin-service";
import { getAiOrchestrationMetrics } from "@/server/services/ai/ai-orchestration-metrics";
import {
  getRuntimeAiProvider,
  isRuntimeAiProviderRunnable
} from "@/server/services/ai/ai-provider-config";
import { getSiteSettings } from "@/server/billing/plan-service";

export async function listAdminCompanies() {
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
}

export async function listAdminSubscriptions() {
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
}

export async function getAdminMonetizationSnapshot() {
  const [billing, activeSubscriptions] = await Promise.all([
    getAdminBillingOverview({
      transactionsLimit: 200
    }),
    prisma.userSubscription.findMany({
      where: {
        status: {
          in: ["ACTIVE", "TRIALING"]
        }
      },
      include: {
        plan: {
          select: {
            priceMonthlyCents: true
          }
        }
      }
    })
  ]);

  const mrrCents = activeSubscriptions.reduce(
    (total, subscription) =>
      subscription.status === "ACTIVE" ? total + subscription.plan.priceMonthlyCents : total,
    0
  );
  const trials = activeSubscriptions.filter((subscription) => subscription.status === "TRIALING").length;
  const active = activeSubscriptions.filter((subscription) => subscription.status === "ACTIVE").length;

  return {
    mrrCents,
    trials,
    active,
    billing
  };
}

export async function getAdminUsageSnapshot() {
  const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [
    usersTotal,
    usersActive7d,
    usersNew7d,
    usersNew30d,
    analysesTotal,
    analyses30d,
    monitoringItems,
    botsEnabled,
    logins7d,
    alerts30d
  ] = await Promise.all([
    prisma.user.count(),
    prisma.userSession.groupBy({
      by: ["userId"],
      where: {
        createdAt: {
          gte: since7d
        }
      }
    }).then((rows) => rows.length),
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
    prisma.userSession.count({
      where: {
        createdAt: {
          gte: since7d
        }
      }
    }),
    prisma.monitoringEvent.count({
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
    analysesTotal,
    analyses30d,
    monitoringItems,
    botsEnabled,
    logins7d,
    alerts30d
  };
}

export async function listAdminEditais() {
  return prisma.analysis.findMany({
    where: {
      kind: "OPPORTUNITY_SCOUT"
    },
    orderBy: {
      updatedAt: "desc"
    },
    take: 400,
    select: {
      id: true,
      kind: true,
      caseName: true,
      agency: true,
      editalNumber: true,
      sessionDate: true,
      opportunityPipelineStage: true,
      overallRisk: true,
      status: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });
}

export async function listAdminAiAnalyses() {
  const [recentReports, assistantMessages, chatMessages] = await Promise.all([
    prisma.generatedReport.findMany({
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

  return {
    recentReports,
    assistantMessages,
    chatMessages,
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
      groq: isRuntimeAiProviderRunnable("groq"),
      gemini: isRuntimeAiProviderRunnable("gemini"),
      ollama: isRuntimeAiProviderRunnable("ollama")
    },
    settingProvider:
      settings.aiProvider === "openai" ||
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

export async function listAdminMonitoringItems() {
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
}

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
