import type { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

const auditLogger = logger.child({
  scope: "admin-audit-service"
});

function sanitizeActionValue(value: string, fallback: string) {
  const normalized = value.trim();
  if (!normalized) {
    return fallback;
  }

  return normalized.slice(0, 100);
}

export async function recordAdminAuditLog(input: {
  adminUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  metadata?: Prisma.InputJsonValue | null;
}) {
  try {
    await prisma.adminAuditLog.create({
      data: {
        adminUserId: input.adminUserId ?? null,
        action: sanitizeActionValue(input.action, "unknown_action"),
        resourceType: sanitizeActionValue(input.resourceType, "unknown_resource"),
        resourceId: input.resourceId?.slice(0, 120) ?? null,
        metadata: input.metadata ?? undefined
      }
    });
  } catch (error) {
    auditLogger.warn("Failed to persist admin audit log.", {
      adminUserId: input.adminUserId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      error
    });
  }
}

