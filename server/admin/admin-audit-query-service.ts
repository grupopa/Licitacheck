import { prisma } from "@/server/infra/database/db";

export async function listAdminAuditLogs(input?: { limit?: number }) {
  const limitRaw = Number(input?.limit);
  const take =
    Number.isFinite(limitRaw) && limitRaw >= 10 ? Math.min(Math.trunc(limitRaw), 400) : 120;

  return prisma.adminAuditLog.findMany({
    orderBy: {
      createdAt: "desc"
    },
    take,
    select: {
      id: true,
      action: true,
      resourceType: true,
      resourceId: true,
      metadata: true,
      createdAt: true,
      adminUser: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });
}

