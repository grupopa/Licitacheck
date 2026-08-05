import { prisma } from "@/server/infra/database/db";
import type { PriceSourceGroup } from "@prisma/client";
import type { CostProfileInput, CostProfileOutput } from "@/types/cost-profile";

export async function getUserCostProfile(userId: string): Promise<CostProfileOutput | null> {
  const profile = await prisma.userCostProfile.findUnique({
    where: { userId }
  });

  if (!profile) return null;

  return {
    id: profile.id,
    userId: profile.userId,
    defaultFreightCents: profile.defaultFreightCents,
    defaultTaxPercent: profile.defaultTaxPercent,
    defaultOperationalPercent: profile.defaultOperationalPercent,
    minimumMarginPercent: profile.minimumMarginPercent,
    targetMarginPercent: profile.targetMarginPercent,
    preferredSourceGroup: profile.preferredSourceGroup,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString()
  };
}

export async function upsertUserCostProfile(
  userId: string,
  input: CostProfileInput
): Promise<CostProfileOutput> {
  const profile = await prisma.userCostProfile.upsert({
    where: { userId },
    create: {
      userId,
      defaultFreightCents: input.defaultFreightCents,
      defaultTaxPercent: input.defaultTaxPercent,
      defaultOperationalPercent: input.defaultOperationalPercent,
      minimumMarginPercent: input.minimumMarginPercent,
      targetMarginPercent: input.targetMarginPercent,
      preferredSourceGroup: input.preferredSourceGroup ?? null
    },
    update: {
      defaultFreightCents: input.defaultFreightCents,
      defaultTaxPercent: input.defaultTaxPercent,
      defaultOperationalPercent: input.defaultOperationalPercent,
      minimumMarginPercent: input.minimumMarginPercent,
      targetMarginPercent: input.targetMarginPercent,
      preferredSourceGroup: input.preferredSourceGroup ?? null
    }
  });

  return {
    id: profile.id,
    userId: profile.userId,
    defaultFreightCents: profile.defaultFreightCents,
    defaultTaxPercent: profile.defaultTaxPercent,
    defaultOperationalPercent: profile.defaultOperationalPercent,
    minimumMarginPercent: profile.minimumMarginPercent,
    targetMarginPercent: profile.targetMarginPercent,
    preferredSourceGroup: profile.preferredSourceGroup,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString()
  };
}
