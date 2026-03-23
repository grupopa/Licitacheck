import "dotenv/config";

import { PrismaClient } from "@prisma/client";

import { getPasswordPolicyIssues } from "../lib/security/password-policy";
import { hashPassword } from "../server/auth/password";
import { ensureBasePlansAndSettings } from "../server/billing/plan-service";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim();
  const name = process.env.ADMIN_BOOTSTRAP_NAME?.trim() || "Administrador LicitaCheck";

  if (!email || !password) {
    throw new Error(
      "ADMIN_BOOTSTRAP_EMAIL and ADMIN_BOOTSTRAP_PASSWORD are required to create or update the admin user."
    );
  }

  const passwordIssues = getPasswordPolicyIssues(password, {
    email,
    name
  });

  if (passwordIssues.length > 0) {
    throw new Error(
      `[bootstrap-admin] Invalid admin password configured: ${passwordIssues.join(" ")}`
    );
  }

  await ensureBasePlansAndSettings();

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.upsert({
    where: {
      email
    },
    update: {
      name,
      role: "ADMIN",
      passwordHash,
      emailVerifiedAt: new Date()
    },
    create: {
      name,
      email,
      role: "ADMIN",
      passwordHash,
      emailVerifiedAt: new Date()
    }
  });

  const enterprisePlan = await prisma.plan.findUniqueOrThrow({
    where: {
      key: "ENTERPRISE"
    }
  });

  const now = new Date();
  const activeSubscription = await prisma.userSubscription.findFirst({
    where: {
      userId: user.id,
      status: {
        in: ["ACTIVE", "TRIALING"]
      },
      currentPeriodEnd: {
        gt: now
      }
    }
  });

  if (!activeSubscription) {
    const currentPeriodEnd = new Date(now);
    currentPeriodEnd.setDate(currentPeriodEnd.getDate() + 30);

    await prisma.userSubscription.create({
      data: {
        userId: user.id,
        planId: enterprisePlan.id,
        status: "ACTIVE",
        currentPeriodStart: now,
        currentPeriodEnd
      }
    });
  }

  console.log(`Admin user ready: ${email}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
