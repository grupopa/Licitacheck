import type {
  PaymentProvider,
  Plan,
  PlanKey,
  Prisma,
  SiteSetting,
  SubscriptionStatus,
  UserSubscription
} from "@prisma/client";

import { getPlanAdditionalCnpjLimit } from "@/lib/constants";
import { prisma } from "@/server/infra/database/db";
import {
  PLAN_CATALOG,
  type BillingCycle,
  type PaymentMethod
} from "@/server/billing/plan-catalog";
import { DEFAULT_SITE_SETTINGS } from "@/server/settings/default-site-settings";

const ACTIVE_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ["ACTIVE", "TRIALING"];
const FREE_TRIAL_PLAN_KEY: PlanKey = "FREE_TRIAL";
const FREE_TRIAL_PERIOD_DAYS = 7;
const DEFAULT_PAID_PERIOD_DAYS = 30;
const PLAN_CATALOG_VERSION = "2026-05-28-pricing-7990-12990-enterprise-sob-consulta";
const PLAN_CATALOG_VERSION_SETTING_KEY = "billing.planCatalogVersion";
const hasLocalDatabaseUrl = /(?:localhost|127\.0\.0\.1):5432/.test(
  process.env.DATABASE_URL ?? ""
);
const shouldUseBillingDb =
  process.env.ALLOW_BUILD_WITHOUT_DATABASE_URL !== "true" &&
  !hasLocalDatabaseUrl &&
  (process.env.NODE_ENV === "production" || process.env.LC_ENABLE_DB_IN_DEV === "true");

export type UserSubscriptionWithPlan = UserSubscription & {
  plan: Plan;
};

type ChangeUserPlanOptions = {
  periodStart?: Date;
  periodEnd?: Date;
  status?: SubscriptionStatus;
  provider?: PaymentProvider;
  billingCycle?: BillingCycle;
  paymentMethod?: PaymentMethod;
  providerCustomerId?: string | null;
  providerPaymentId?: string | null;
  providerSubscriptionId?: string | null;
  providerInvoiceUrl?: string | null;
  amountCents?: number | null;
};

export async function ensureBasePlansAndSettings() {
  const existingCatalogVersionSetting = await prisma.siteSetting.findUnique({
    where: {
      key: PLAN_CATALOG_VERSION_SETTING_KEY
    },
    select: {
      value: true
    }
  });
  const existingCatalogVersion =
    typeof existingCatalogVersionSetting?.value === "string"
      ? existingCatalogVersionSetting.value
      : null;
  const shouldRefreshPlanCatalog = existingCatalogVersion !== PLAN_CATALOG_VERSION;

  for (const [index, plan] of PLAN_CATALOG.entries()) {
    await prisma.plan.upsert({
      where: {
        key: plan.key
      },
      create: {
        ...plan,
        displayOrder: index
      },
      update: shouldRefreshPlanCatalog
        ? {
            name: plan.name,
            description: plan.description,
            priceMonthlyCents: plan.priceMonthlyCents,
            analysesPerMonth: plan.analysesPerMonth,
            aiEnabled: plan.aiEnabled,
            exportEnabled: plan.exportEnabled,
            prioritySupport: plan.prioritySupport,
            teamSeats: plan.teamSeats,
            displayOrder: index
          }
        : {}
    });
  }

  await Promise.all([
    ...Object.entries(DEFAULT_SITE_SETTINGS).map(([key, value]) =>
      prisma.siteSetting.upsert({
        where: { key },
        create: { key, value: value as Prisma.InputJsonValue },
        update: {}
      })
    ),
    shouldRefreshPlanCatalog
      ? prisma.siteSetting.upsert({
          where: {
            key: PLAN_CATALOG_VERSION_SETTING_KEY
          },
          create: {
            key: PLAN_CATALOG_VERSION_SETTING_KEY,
            value: PLAN_CATALOG_VERSION
          },
          update: {
            value: PLAN_CATALOG_VERSION
          }
        })
      : Promise.resolve()
  ]);
}

export async function listPlans() {
  if (!shouldUseBillingDb) {
    return PLAN_CATALOG.map((plan, index) => ({
      id: `fallback-${plan.key}`,
      displayOrder: index,
      isActive: true,
      ...plan,
      createdAt: new Date(),
      updatedAt: new Date()
    }));
  }

  await ensureBasePlansAndSettings();

  return prisma.plan.findMany({
    where: {
      isActive: true
    },
    orderBy: {
      displayOrder: "asc"
    }
  });
}

export async function getAllPlansForAdmin() {
  await ensureBasePlansAndSettings();

  return prisma.plan.findMany({
    orderBy: {
      displayOrder: "asc"
    }
  });
}

export async function getSiteSettings() {
  if (!shouldUseBillingDb) {
    return DEFAULT_SITE_SETTINGS as unknown as Record<string, SiteSetting["value"]>;
  }

  await ensureBasePlansAndSettings();

  const settings = await prisma.siteSetting.findMany({
    orderBy: {
      key: "asc"
    }
  });

  return Object.fromEntries(settings.map((setting) => [setting.key, setting.value])) as Record<
    string,
    SiteSetting["value"]
  >;
}

function buildSubscriptionWindow(planKey: PlanKey, periodStart: Date) {
  const periodEnd = new Date(periodStart);

  if (planKey === FREE_TRIAL_PLAN_KEY) {
    periodEnd.setDate(periodEnd.getDate() + FREE_TRIAL_PERIOD_DAYS);

    return {
      periodEnd,
      status: "TRIALING" as const
    };
  }

  periodEnd.setDate(periodEnd.getDate() + DEFAULT_PAID_PERIOD_DAYS);

  return {
    periodEnd,
    status: "ACTIVE" as const
  };
}

export async function ensureUserSubscription(userId: string, planKey: PlanKey = "FREE_TRIAL") {
  await ensureBasePlansAndSettings();
  const now = new Date();

  const activeSubscription = await prisma.userSubscription.findFirst({
    where: {
      userId,
      status: {
        in: ACTIVE_SUBSCRIPTION_STATUSES
      },
      currentPeriodEnd: {
        gt: now
      }
    },
    include: {
      plan: true
    },
    orderBy: {
      currentPeriodEnd: "desc"
    }
  });

  if (activeSubscription) {
    return activeSubscription;
  }

  const latestSubscription = await prisma.userSubscription.findFirst({
    where: {
      userId
    },
    include: {
      plan: true
    },
    orderBy: {
      currentPeriodEnd: "desc"
    }
  });

  if (latestSubscription?.plan.key === FREE_TRIAL_PLAN_KEY) {
    if (latestSubscription.currentPeriodEnd <= now && latestSubscription.status !== "CANCELED") {
      return prisma.userSubscription.update({
        where: {
          id: latestSubscription.id
        },
        data: {
          status: "CANCELED"
        },
        include: {
          plan: true
        }
      });
    }

    return latestSubscription;
  }

  const targetPlanKey: PlanKey =
    planKey === FREE_TRIAL_PLAN_KEY && latestSubscription ? "STARTER" : planKey;

  const targetPlan = await prisma.plan.findUniqueOrThrow({
    where: {
      key: targetPlanKey
    }
  });

  const periodStart = now;
  const { periodEnd, status } = buildSubscriptionWindow(targetPlan.key, periodStart);

  const subscription = await prisma.userSubscription.create({
    data: {
      userId,
      planId: targetPlan.id,
      status,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd
    },
    include: {
      plan: true
    }
  });

  await enforcePlanCnpjLimitAfterPlanChange(userId, targetPlan.key);

  return subscription;
}

export async function getUserSubscription(userId: string) {
  return ensureUserSubscription(userId);
}

export async function changeUserPlan(
  userId: string,
  planKey: PlanKey,
  options?: ChangeUserPlanOptions
) {
  await ensureBasePlansAndSettings();

  const plan = await prisma.plan.findUniqueOrThrow({
    where: {
      key: planKey
    }
  });

  const now = new Date();
  const periodStart = options?.periodStart ?? now;

  await prisma.userSubscription.updateMany({
    where: {
      userId,
      status: {
        in: ACTIVE_SUBSCRIPTION_STATUSES
      },
      currentPeriodEnd: {
        gt: periodStart
      }
    },
    data: {
      status: "CANCELED",
      currentPeriodEnd: periodStart
    }
  });

  const fallbackWindow = buildSubscriptionWindow(plan.key, periodStart);
  const periodEnd =
    options?.periodEnd && options.periodEnd.getTime() > periodStart.getTime()
      ? options.periodEnd
      : fallbackWindow.periodEnd;
  const status =
    options?.status === "ACTIVE" || options?.status === "TRIALING"
      ? options.status
      : fallbackWindow.status;

  const subscription = await prisma.userSubscription.create({
    data: {
      userId,
      planId: plan.id,
      status,
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      provider: options?.provider,
      billingCycle: options?.billingCycle,
      paymentMethod: options?.paymentMethod,
      providerCustomerId: options?.providerCustomerId ?? undefined,
      providerPaymentId: options?.providerPaymentId ?? undefined,
      providerSubscriptionId: options?.providerSubscriptionId ?? undefined,
      providerInvoiceUrl: options?.providerInvoiceUrl ?? undefined,
      amountCents: options?.amountCents ?? undefined
    },
    include: {
      plan: true
    }
  });

  await enforcePlanCnpjLimitAfterPlanChange(userId, plan.key);

  return subscription;
}

export async function countAnalysesInCurrentPeriod(userId: string) {
  const subscription = await ensureUserSubscription(userId);

  const count = await prisma.analysis.count({
    where: {
      userId,
      createdAt: {
        gte: subscription.currentPeriodStart,
        lte: subscription.currentPeriodEnd
      }
    }
  });

  return {
    subscription,
    count
  };
}

async function enforcePlanCnpjLimitAfterPlanChange(userId: string, planKey: PlanKey) {
  const profile = await prisma.userBusinessProfile.findUnique({
    where: {
      userId
    },
    select: {
      id: true,
      additionalCnpjs: true
    }
  });
  if (!profile) {
    return;
  }

  const maxAdditionalCnpjs = getPlanAdditionalCnpjLimit(planKey);
  if (profile.additionalCnpjs.length <= maxAdditionalCnpjs) {
    return;
  }

  await prisma.userBusinessProfile.update({
    where: {
      id: profile.id
    },
    data: {
      additionalCnpjs: profile.additionalCnpjs.slice(0, maxAdditionalCnpjs)
    }
  });
}
