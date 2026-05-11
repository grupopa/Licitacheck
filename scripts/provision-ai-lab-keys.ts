import { config as loadEnv } from "dotenv";
import type { Prisma } from "@prisma/client";

loadEnv();

import { prisma } from "@/server/db";
import { serverEnv } from "@/server/config/env";
import { provisionAiLabKey } from "@/server/services/ai/ai-lab-client";

type CliOptions = {
  all: boolean;
  dryRun: boolean;
  force: boolean;
  email?: string;
  userId?: string;
  limit: number;
};

function hasFlag(name: string) {
  return process.argv.slice(2).includes(`--${name}`);
}

function getArgValue(name: string) {
  const prefix = `--${name}=`;
  const inline = process.argv.slice(2).find((arg) => arg.startsWith(prefix));

  if (inline) {
    return inline.slice(prefix.length);
  }

  const index = process.argv.slice(2).indexOf(`--${name}`);
  return index >= 0 ? process.argv.slice(2)[index + 1] : undefined;
}

function parseOptions(): CliOptions {
  const limitValue = Number(getArgValue("limit") ?? 100);
  const options = {
    all: hasFlag("all"),
    dryRun: hasFlag("dry-run"),
    force: hasFlag("force"),
    email: getArgValue("email")?.trim().toLowerCase(),
    userId: getArgValue("user-id")?.trim(),
    limit: Number.isFinite(limitValue) ? Math.max(1, Math.min(500, Math.trunc(limitValue))) : 100
  };

  if (!options.all && !options.email && !options.userId) {
    throw new Error(
      [
        "Informe --email=<email>, --user-id=<id> ou --all.",
        "Exemplos:",
        "  npm run ai-lab:provision-keys -- --email=cliente@example.com",
        "  npm run ai-lab:provision-keys -- --all --limit=100",
        "  npm run ai-lab:provision-keys -- --email=cliente@example.com --force"
      ].join("\n")
    );
  }

  return options;
}

function buildUserWhere(options: CliOptions): Prisma.UserWhereInput {
  const where: Prisma.UserWhereInput = {};

  if (options.email) {
    where.email = {
      equals: options.email,
      mode: "insensitive"
    };
  }

  if (options.userId) {
    where.id = options.userId;
  }

  if (!options.force) {
    where.OR = [
      {
        aiLabApiKey: null
      },
      {
        aiLabApiKey: ""
      }
    ];
  }

  return where;
}

function resolveAiLabPlan(user: {
  role: string;
  subscriptions: Array<{
    plan: {
      key: string;
    };
  }>;
}) {
  const planKey = user.subscriptions[0]?.plan.key;

  if (planKey) {
    return planKey;
  }

  return user.role === "ADMIN" ? "ENTERPRISE" : "FREE_TRIAL";
}

async function main() {
  const options = parseOptions();

  if (!options.dryRun && !serverEnv.AI_LAB_ADMIN_KEY?.trim()) {
    throw new Error("AI_LAB_ADMIN_KEY nao esta configurada. Configure a chave admin antes de provisionar tokens.");
  }

  if (options.dryRun && !serverEnv.AI_LAB_ADMIN_KEY?.trim()) {
    console.warn("AI_LAB_ADMIN_KEY nao esta configurada. Dry-run vai listar candidatos sem provisionar.");
  }

  if (!serverEnv.AI_LAB_ENABLED) {
    console.warn("AI_LAB_ENABLED=false. Os tokens podem ser gerados, mas o app nao usara o AI Lab ate habilitar a flag.");
  }

  const users = await prisma.user.findMany({
    where: buildUserWhere(options),
    orderBy: {
      createdAt: "asc"
    },
    take: options.limit,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      aiLabApiKey: true,
      subscriptions: {
        orderBy: {
          currentPeriodEnd: "desc"
        },
        take: 1,
        select: {
          plan: {
            select: {
              key: true
            }
          }
        }
      }
    }
  });

  if (users.length === 0) {
    console.log("Nenhum usuario encontrado para provisionar.");
    return;
  }

  let provisioned = 0;
  let skipped = 0;
  let failed = 0;

  for (const user of users) {
    if (user.aiLabApiKey && !options.force) {
      skipped += 1;
      console.log(`skip user=${user.id} email=${user.email} reason=already_has_key`);
      continue;
    }

    const plan = resolveAiLabPlan(user);

    if (options.dryRun) {
      skipped += 1;
      console.log(`dry-run user=${user.id} email=${user.email} plan=${plan}`);
      continue;
    }

    const apiKey = await provisionAiLabKey({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      plan
    });

    if (!apiKey) {
      failed += 1;
      console.log(`fail user=${user.id} email=${user.email} reason=ai_lab_returned_no_key`);
      continue;
    }

    await prisma.user.update({
      where: {
        id: user.id
      },
      data: {
        aiLabApiKey: apiKey
      }
    });

    provisioned += 1;
    console.log(`ok user=${user.id} email=${user.email} keyLength=${apiKey.length}`);
  }

  console.log(
    JSON.stringify(
      {
        checked: users.length,
        provisioned,
        skipped,
        failed,
        dryRun: options.dryRun,
        force: options.force
      },
      null,
      2
    )
  );

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
