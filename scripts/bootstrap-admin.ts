import "dotenv/config";

import type { Prisma, PrismaClient } from "@prisma/client";

import { getPasswordPolicyIssues } from "../lib/security/password-policy";
import { hashPassword } from "../server/auth/password";
import { PLAN_CATALOG } from "../server/billing/plan-catalog";
import { DEFAULT_SITE_SETTINGS } from "../server/settings/default-site-settings";

const lgpdTermsVersion = process.env.LGPD_TERMS_VERSION?.trim() || "2026-03-27";
const lgpdPrivacyVersion = process.env.LGPD_PRIVACY_POLICY_VERSION?.trim() || "2026-03-27";

function normalizePrismaEngineForBootstrap() {
  const datasourceUrl = process.env.DATABASE_URL?.trim() ?? "";
  const hasPrismaProxyProtocol =
    datasourceUrl.startsWith("prisma://") || datasourceUrl.startsWith("prisma+postgres://");
  const configuredEngineType = process.env.PRISMA_CLIENT_ENGINE_TYPE?.trim().toLowerCase();

  if (!hasPrismaProxyProtocol && configuredEngineType !== "library") {
    process.env.PRISMA_CLIENT_ENGINE_TYPE = "library";
  }
}

async function createPrismaClient() {
  normalizePrismaEngineForBootstrap();
  const { PrismaClient } = await import("@prisma/client");
  return new PrismaClient();
}

async function ensureBasePlansAndSettingsWithLocalPrisma(prisma: PrismaClient) {
  for (const [index, plan] of PLAN_CATALOG.entries()) {
    await prisma.plan.upsert({
      where: {
        key: plan.key
      },
      create: {
        ...plan,
        displayOrder: index
      },
      update: {}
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

  const prisma = await createPrismaClient();

  try {
    await ensureBasePlansAndSettingsWithLocalPrisma(prisma);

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

    const now = new Date();
    await Promise.all([
      prisma.userPrivacyConsent.upsert({
        where: {
          userId_type: {
            userId: user.id,
            type: "TERMS_OF_USE"
          }
        },
        create: {
          userId: user.id,
          type: "TERMS_OF_USE",
          status: "GRANTED",
          version: lgpdTermsVersion,
          legalBasis: "execucao_de_contrato",
          source: "bootstrap-admin",
          grantedAt: now
        },
        update: {
          status: "GRANTED",
          version: lgpdTermsVersion,
          legalBasis: "execucao_de_contrato",
          source: "bootstrap-admin",
          grantedAt: now,
          revokedAt: null
        }
      }),
      prisma.userPrivacyConsent.upsert({
        where: {
          userId_type: {
            userId: user.id,
            type: "PRIVACY_POLICY"
          }
        },
        create: {
          userId: user.id,
          type: "PRIVACY_POLICY",
          status: "GRANTED",
          version: lgpdPrivacyVersion,
          legalBasis: "cumprimento_obrigacao_legal",
          source: "bootstrap-admin",
          grantedAt: now
        },
        update: {
          status: "GRANTED",
          version: lgpdPrivacyVersion,
          legalBasis: "cumprimento_obrigacao_legal",
          source: "bootstrap-admin",
          grantedAt: now,
          revokedAt: null
        }
      })
    ]);

    await prisma.userPrivacyConsentLog.createMany({
      data: [
        {
          userId: user.id,
          type: "TERMS_OF_USE",
          status: "GRANTED",
          version: lgpdTermsVersion,
          legalBasis: "execucao_de_contrato",
          source: "bootstrap-admin"
        },
        {
          userId: user.id,
          type: "PRIVACY_POLICY",
          status: "GRANTED",
          version: lgpdPrivacyVersion,
          legalBasis: "cumprimento_obrigacao_legal",
          source: "bootstrap-admin"
        }
      ]
    });

    const enterprisePlan = await prisma.plan.findUniqueOrThrow({
      where: {
        key: "ENTERPRISE"
      }
    });

    const activeSubscriptions = await prisma.userSubscription.findMany({
      where: {
        userId: user.id,
        status: {
          in: ["ACTIVE", "TRIALING"]
        },
        currentPeriodEnd: {
          gt: now
        }
      },
      orderBy: {
        currentPeriodEnd: "desc"
      }
    });

    const primaryActiveSubscription = activeSubscriptions[0];

    if (!primaryActiveSubscription) {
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
    } else {
      if (primaryActiveSubscription.planId !== enterprisePlan.id) {
        await prisma.userSubscription.update({
          where: {
            id: primaryActiveSubscription.id
          },
          data: {
            planId: enterprisePlan.id,
            status: "ACTIVE",
            currentPeriodStart: now
          }
        });
      }

      const redundantActiveIds = activeSubscriptions.slice(1).map((subscription) => subscription.id);

      if (redundantActiveIds.length > 0) {
        await prisma.userSubscription.updateMany({
          where: {
            id: {
              in: redundantActiveIds
            }
          },
          data: {
            status: "CANCELED"
          }
        });
      }
    }

    console.log(`Admin user ready: ${email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

