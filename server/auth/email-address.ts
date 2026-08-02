import { prisma } from "@/server/infra/database/db";

export function normalizeEmailAddress(value: string) {
  return value.trim().toLowerCase();
}

export function buildInsensitiveEmailFilter(email: string) {
  return {
    equals: normalizeEmailAddress(email),
    mode: "insensitive" as const
  };
}

export async function findUsersByInsensitiveEmail(input: {
  email: string;
  excludeUserId?: string;
  take?: number;
}) {
  return prisma.user.findMany({
    where: {
      email: buildInsensitiveEmailFilter(input.email),
      ...(input.excludeUserId
        ? {
            id: {
              not: input.excludeUserId
            }
          }
        : {})
    },
    orderBy: {
      createdAt: "asc"
    },
    take: input.take ?? 2
  });
}
