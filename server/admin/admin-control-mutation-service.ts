import {
  type AnalysisStatus,
  type BillingCheckoutStatus,
  type MonitoringAlertChannel,
  type MonitoringItemPriority,
  type MonitoringItemStatus,
  type OverallRisk,
  type PlanKey,
  type SubscriptionStatus
} from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import {
  clearRuntimeAiProviderCache,
  type RuntimeAiProvider
} from "@/server/services/ai/ai-provider-config";
import { rerunAnalysis } from "@/server/services/analysis-service";
import { runMonitoringItemNow } from "@/src/modules/monitoring-v2/services/monitoring-orchestrator.service";

export async function updateAdminSubscriptionById(input: {
  subscriptionId: string;
  planKey?: PlanKey;
  status?: SubscriptionStatus;
  currentPeriodEnd?: Date;
}) {
  const subscription = await prisma.userSubscription.findUnique({
    where: {
      id: input.subscriptionId
    },
    select: {
      id: true,
      planId: true
    }
  });

  if (!subscription) {
    throw new AppError({
      message: "Assinatura não encontrada.",
      code: "ADMIN_SUBSCRIPTION_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  let nextPlanId = subscription.planId;
  if (input.planKey) {
    const targetPlan = await prisma.plan.findUnique({
      where: {
        key: input.planKey
      },
      select: {
        id: true
      }
    });
    if (!targetPlan) {
      throw new AppError({
        message: "Plano alvo não encontrado.",
        code: "ADMIN_SUBSCRIPTION_PLAN_NOT_FOUND",
        statusCode: 404,
        exposeMessage: true
      });
    }
    nextPlanId = targetPlan.id;
  }

  return prisma.userSubscription.update({
    where: {
      id: input.subscriptionId
    },
    data: {
      planId: nextPlanId,
      status: input.status,
      ...(input.currentPeriodEnd ? { currentPeriodEnd: input.currentPeriodEnd } : {})
    },
    include: {
      plan: {
        select: {
          key: true,
          name: true
        }
      },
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

export async function updateAdminCompanyProfileById(input: {
  profileId: string;
  companyName?: string;
  tradeName?: string;
  primaryCnaeCode?: string;
  primaryCnaeDescription?: string;
  secondaryCnaeCodes: string[];
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
}) {
  const profile = await prisma.userBusinessProfile.findUnique({
    where: {
      id: input.profileId
    },
    select: {
      id: true
    }
  });

  if (!profile) {
    throw new AppError({
      message: "Perfil de empresa não encontrado.",
      code: "ADMIN_COMPANY_PROFILE_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return prisma.userBusinessProfile.update({
    where: {
      id: input.profileId
    },
    data: {
      companyName: input.companyName || null,
      tradeName: input.tradeName || null,
      primaryCnaeCode: input.primaryCnaeCode || null,
      primaryCnaeDescription: input.primaryCnaeDescription || null,
      secondaryCnaeCodes: input.secondaryCnaeCodes,
      secondaryCnaeDescriptions: input.secondaryCnaeDescriptions,
      keywordHints: input.keywordHints
    },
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
}

export async function updateAdminBidProfileById(input: {
  bidProfileId: string;
  mode: "DISABLED" | "ASSISTED" | "AUTO_DRY_RUN" | "AUTO_LIVE";
  isEnabled: boolean;
  minBidCents: number | null;
  maxBidCents: number | null;
  decrementStepCents: number | null;
  maxRounds: number;
  targetWinRate: number | null;
}) {
  const profile = await prisma.opportunityBidProfile.findUnique({
    where: {
      id: input.bidProfileId
    },
    select: {
      id: true
    }
  });

  if (!profile) {
    throw new AppError({
      message: "Perfil de robô não encontrado.",
      code: "ADMIN_BID_PROFILE_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return prisma.opportunityBidProfile.update({
    where: {
      id: input.bidProfileId
    },
    data: {
      mode: input.mode,
      isEnabled: input.isEnabled,
      minBidCents: input.minBidCents,
      maxBidCents: input.maxBidCents,
      decrementStepCents: input.decrementStepCents,
      maxRounds: input.maxRounds,
      targetWinRate: input.targetWinRate
    },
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
          editalNumber: true
        }
      }
    }
  });
}

export async function updateAdminAiRuntimeProvider(input: {
  provider: RuntimeAiProvider;
}) {
  const updated = await prisma.siteSetting.upsert({
    where: {
      key: "aiProvider"
    },
    create: {
      key: "aiProvider",
      value: input.provider
    },
    update: {
      value: input.provider
    }
  });

  clearRuntimeAiProviderCache();
  return updated;
}

export async function updateAdminAnalysisById(input: {
  analysisId: string;
  status?: AnalysisStatus;
  overallRisk?: OverallRisk;
  opportunityPipelineStage?:
    | "NOVA_OPORTUNIDADE"
    | "EM_TRIAGEM"
    | "EM_ANALISE"
    | "APROVADA"
    | "DESCARTADA"
    | "ACOMPANHAMENTO"
    | "GANHA"
    | null;
}) {
  const analysis = await prisma.analysis.findUnique({
    where: {
      id: input.analysisId
    },
    select: {
      id: true
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Análise não encontrada.",
      code: "ADMIN_ANALYSIS_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return prisma.analysis.update({
    where: {
      id: input.analysisId
    },
    data: {
      ...(input.status ? { status: input.status } : {}),
      ...(input.overallRisk ? { overallRisk: input.overallRisk } : {}),
      ...(input.opportunityPipelineStage !== undefined
        ? { opportunityPipelineStage: input.opportunityPipelineStage }
        : {})
    },
    select: {
      id: true,
      kind: true,
      caseName: true,
      agency: true,
      editalNumber: true,
      status: true,
      overallRisk: true,
      opportunityPipelineStage: true,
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

export async function deleteAdminAnalysisById(input: { analysisId: string }) {
  const analysis = await prisma.analysis.findUnique({
    where: {
      id: input.analysisId
    },
    select: {
      id: true,
      kind: true,
      caseName: true,
      userId: true
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Análise não encontrada.",
      code: "ADMIN_ANALYSIS_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  await prisma.analysis.delete({
    where: {
      id: input.analysisId
    }
  });

  return analysis;
}

export async function rerunAdminAnalysisById(input: { analysisId: string }) {
  const analysis = await prisma.analysis.findUnique({
    where: {
      id: input.analysisId
    },
    select: {
      id: true,
      userId: true,
      kind: true,
      caseName: true
    }
  });

  if (!analysis) {
    throw new AppError({
      message: "Análise não encontrada.",
      code: "ADMIN_ANALYSIS_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  await rerunAnalysis(analysis.userId, analysis.id);
  return analysis;
}

export async function updateAdminMonitoringItemById(input: {
  itemId: string;
  status?: MonitoringItemStatus;
  priority?: MonitoringItemPriority;
  alertChannels?: MonitoringAlertChannel[];
}) {
  const item = await prisma.monitoringItem.findUnique({
    where: {
      id: input.itemId
    },
    select: {
      id: true
    }
  });

  if (!item) {
    throw new AppError({
      message: "Item monitorado não encontrado.",
      code: "ADMIN_MONITORING_ITEM_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return prisma.monitoringItem.update({
    where: {
      id: input.itemId
    },
    data: {
      ...(input.status ? { status: input.status } : {}),
      ...(input.priority ? { priority: input.priority } : {}),
      ...(input.alertChannels ? { alertChannels: input.alertChannels } : {}),
      ...(input.status === "ACTIVE" ? { nextPollAt: new Date() } : {})
    },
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
}

export async function runAdminMonitoringItemById(input: {
  itemId: string;
  maxEvents?: number;
}) {
  const item = await prisma.monitoringItem.findUnique({
    where: {
      id: input.itemId
    },
    select: {
      id: true,
      userId: true
    }
  });

  if (!item) {
    throw new AppError({
      message: "Item monitorado não encontrado.",
      code: "ADMIN_MONITORING_ITEM_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const result = await runMonitoringItemNow({
    userId: item.userId,
    itemId: item.id,
    maxEvents: input.maxEvents
  });

  return {
    item,
    result
  };
}

export async function deleteAdminMonitoringItemById(input: { itemId: string }) {
  const item = await prisma.monitoringItem.findUnique({
    where: {
      id: input.itemId
    },
    select: {
      id: true,
      userId: true
    }
  });

  if (!item) {
    throw new AppError({
      message: "Item monitorado não encontrado.",
      code: "ADMIN_MONITORING_ITEM_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  await prisma.monitoringItem.delete({
    where: {
      id: input.itemId
    }
  });

  return item;
}

export async function updateAdminBillingSessionById(input: {
  sessionId: string;
  status: BillingCheckoutStatus;
  paidAt?: Date | null;
}) {
  const session = await prisma.billingCheckoutSession.findUnique({
    where: {
      id: input.sessionId
    },
    select: {
      id: true
    }
  });

  if (!session) {
    throw new AppError({
      message: "Sessão de cobrança não encontrada.",
      code: "ADMIN_BILLING_SESSION_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return prisma.billingCheckoutSession.update({
    where: {
      id: input.sessionId
    },
    data: {
      status: input.status,
      paidAt:
        input.status === "APPROVED"
          ? input.paidAt ?? new Date()
          : input.status === "PENDING"
            ? null
            : input.paidAt ?? null
    },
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
}
