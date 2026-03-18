import { Prisma, type PlanKey, type UserRole } from "@prisma/client";

import { prisma } from "@/server/db";
import {
  changeUserPlan,
  ensureBasePlansAndSettings,
  getAllPlansForAdmin,
  getSiteSettings
} from "@/server/billing/plan-service";

export async function getAdminConsoleData() {
  await ensureBasePlansAndSettings();

  const [plans, siteSettings, users] = await Promise.all([
    getAllPlansForAdmin(),
    getSiteSettings(),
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
