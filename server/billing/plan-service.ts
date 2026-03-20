import type { Plan, PlanKey, Prisma, SiteSetting, SubscriptionStatus, UserSubscription } from "@prisma/client";

import { prisma } from "@/server/db";
import { PLAN_CATALOG } from "@/server/billing/plan-catalog";
import { DEFAULT_SITE_SETTINGS } from "@/server/settings/default-site-settings";

const ACTIVE_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = ["ACTIVE", "TRIALING"];
const FREE_TRIAL_PLAN_KEY: PlanKey = "FREE_TRIAL";
const FREE_TRIAL_PERIOD_DAYS = 7;
const DEFAULT_PAID_PERIOD_DAYS = 30;

export type UserSubscriptionWithPlan = UserSubscription & {
  plan: Plan;
};

export async function ensureBasePlansAndSettings() {
  for (const [index, plan] of PLAN_CATALOG.entries()) {
    await prisma.plan.upsert({
      where: {
        key: plan.key
      },
      create: {
        ...plan,
        displayOrder: index
      },
      update: {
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
    });
  }

  await Promise.all(
    Object.entries(DEFAULT_SITE_SETTINGS).map(([key, value]) =>
      prisma.siteSetting.upsert({
        where: { key },
        create: { key, value: value as Prisma.InputJsonValue },
        update: {}
      })
    )
  );
}

export async function listPlans() {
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

  const activeSubscription = await prisma.userSubscription.findFirst({
    where: {
      userId,
      status: {
        in: ACTIVE_SUBSCRIPTION_STATUSES
      },
      currentPeriodEnd: {
        gt: new Date()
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
    return latestSubscription;
  }

  const targetPlanKey: PlanKey =
    planKey === FREE_TRIAL_PLAN_KEY && latestSubscription ? "STARTER" : planKey;

  const targetPlan = await prisma.plan.findUniqueOrThrow({
    where: {
      key: targetPlanKey
    }
  });

  const periodStart = new Date();
  const { periodEnd, status } = buildSubscriptionWindow(targetPlan.key, periodStart);

  return prisma.userSubscription.create({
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
}

export async function getUserSubscription(userId: string) {
  return ensureUserSubscription(userId);
}

export async function changeUserPlan(userId: string, planKey: PlanKey) {
  await ensureBasePlansAndSettings();

  const plan = await prisma.plan.findUniqueOrThrow({
    where: {
      key: planKey
    }
  });

  const now = new Date();

  await prisma.userSubscription.updateMany({
    where: {
      userId,
      status: {
        in: ACTIVE_SUBSCRIPTION_STATUSES
      },
      currentPeriodEnd: {
        gt: now
      }
    },
    data: {
      status: "CANCELED",
      currentPeriodEnd: now
    }
  });

  const { periodEnd, status } = buildSubscriptionWindow(plan.key, now);

  return prisma.userSubscription.create({
    data: {
      userId,
      planId: plan.id,
      status,
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd
    },
    include: {
      plan: true
    }
  });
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
