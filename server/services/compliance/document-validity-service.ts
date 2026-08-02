import { Prisma, type AnalysisKind, type DocumentCategory, type PlanKey } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { DOCUMENT_VALIDITY_ALERT_NOTIFICATION_TITLE } from "@/server/services/compliance/document-validity-alert-constants";

const MILLIS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_WINDOW_DAYS = 30;
const DEFAULT_LIMIT = 10;
const DEFAULT_MAX_USERS = 200;
const defaultPlanOrder: PlanKey[] = ["FREE_TRIAL", "STARTER", "PRO", "ENTERPRISE"];

export const validityTrackedCategories: DocumentCategory[] = [
  "CERTIDAO_FEDERAL",
  "CERTIDAO_ESTADUAL",
  "CERTIDAO_MUNICIPAL",
  "FGTS",
  "CNDT",
  "FALENCIA_CONCORDATA",
  "BALANCO_PATRIMONIAL",
  "CONTRATO_SOCIAL",
  "DECLARACAO"
];

export type DocumentValidityStatus = "EXPIRED" | "EXPIRING_SOON";

export type DocumentValidityIssue = {
  uploadedDocumentId: string;
  analysisId: string;
  analysisKind: AnalysisKind;
  caseName: string;
  agency: string;
  originalName: string;
  category: DocumentCategory;
  expiryDate: Date;
  status: DocumentValidityStatus;
  daysUntilExpiry: number;
};

export type UserDocumentValiditySummary = {
  windowDays: number;
  expiredCount: number;
  expiringSoonCount: number;
  totalAlerts: number;
  issues: DocumentValidityIssue[];
};

export type AdminDocumentValidityIssue = DocumentValidityIssue & {
  userId: string;
  userName: string;
  userEmail: string;
  tenantCnpj: string | null;
};

export type AdminDocumentValiditySummary = {
  windowDays: number;
  expiredCount: number;
  expiringSoonCount: number;
  totalAlerts: number;
  affectedUsers: number;
  dispatchToday: {
    sentUsers: number;
    reengagementUsers: number;
    affectedUsers: number;
    coveragePercent: number;
  };
  planBreakdown: Array<{
    planKey: PlanKey;
    affectedUsers: number;
    expiredUsers: number;
    expiringSoonUsers: number;
    sentTodayUsers: number;
    reengagementTodayUsers: number;
    sendCoveragePercent: number;
  }>;
  issues: AdminDocumentValidityIssue[];
};

export type DocumentValidityAlertUserTarget = {
  userId: string;
  userName: string;
  userEmail: string;
  userPhone: string | null;
  userWhatsappNumber: string | null;
  emailVerifiedAt: Date | null;
  planKey: PlanKey | null;
  tenantCnpj: string | null;
};

type ValidityDocumentRow = {
  id: string;
  analysisId: string;
  originalName: string;
  category: DocumentCategory;
  parsedExpiryDate: Date;
  uploadedAt: Date;
  analysis: {
    kind: AnalysisKind;
    caseName: string;
    agency: string;
  };
};

function sanitizeWindowDays(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_WINDOW_DAYS;
  }

  return Math.min(Math.max(Math.trunc(value), 1), 120);
}

function sanitizeLimit(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_LIMIT;
  }

  return Math.min(Math.max(Math.trunc(value), 1), 30);
}

function sanitizeMaxUsers(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_MAX_USERS;
  }

  return Math.min(Math.max(Math.trunc(value), 1), 5_000);
}

function toHorizon(now: Date, windowDays: number) {
  return new Date(now.getTime() + windowDays * MILLIS_PER_DAY);
}

function toDaysUntilExpiry(expiryDate: Date, now: Date) {
  return Math.ceil((expiryDate.getTime() - now.getTime()) / MILLIS_PER_DAY);
}

function toStatus(expiryDate: Date, now: Date): DocumentValidityStatus {
  return expiryDate.getTime() < now.getTime() ? "EXPIRED" : "EXPIRING_SOON";
}

function readFollowUpLevel(metadata: Prisma.JsonValue | null | undefined) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }

  const rawValue = (metadata as Record<string, unknown>).followUpLevel;
  if (rawValue === "D1" || rawValue === "INITIAL") {
    return rawValue;
  }

  return null;
}

function toUtcDayWindow(now: Date) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);

  return { start, end };
}

function userBaseWhere(userId: string): Prisma.UploadedDocumentWhereInput {
  return {
    category: {
      in: validityTrackedCategories
    },
    parsedExpiryDate: {
      not: null
    },
    analysis: {
      userId
    }
  };
}

function customerBaseWhere(): Prisma.UploadedDocumentWhereInput {
  return {
    category: {
      in: validityTrackedCategories
    },
    parsedExpiryDate: {
      not: null
    },
    analysis: {
      user: {
        role: "CUSTOMER"
      }
    }
  };
}

function pickLatestDocumentPerCategory(rows: ValidityDocumentRow[]) {
  const latestByCategory = new Map<DocumentCategory, ValidityDocumentRow>();

  for (const row of rows) {
    if (!latestByCategory.has(row.category)) {
      latestByCategory.set(row.category, row);
    }
  }

  return Array.from(latestByCategory.values());
}

async function listLatestValidityDocumentsForUser(userId: string) {
  const rows = await prisma.uploadedDocument.findMany({
    where: {
      ...userBaseWhere(userId)
    },
    orderBy: [
      {
        uploadedAt: "desc"
      },
      {
        updatedAt: "desc"
      }
    ],
    select: {
      id: true,
      analysisId: true,
      originalName: true,
      category: true,
      parsedExpiryDate: true,
      uploadedAt: true,
      analysis: {
        select: {
          kind: true,
          caseName: true,
          agency: true
        }
      }
    }
  });

  return pickLatestDocumentPerCategory(
    rows.filter((row): row is ValidityDocumentRow => row.parsedExpiryDate instanceof Date)
  );
}

function summarizeUserValidityFromRows(input: {
  rows: ValidityDocumentRow[];
  now: Date;
  horizon: Date;
  limit: number;
}) {
  const rowsInWindow = input.rows
    .filter((row) => row.parsedExpiryDate.getTime() <= input.horizon.getTime())
    .sort((left, right) => left.parsedExpiryDate.getTime() - right.parsedExpiryDate.getTime());

  let expiredCount = 0;
  let expiringSoonCount = 0;

  for (const row of rowsInWindow) {
    if (row.parsedExpiryDate.getTime() < input.now.getTime()) {
      expiredCount += 1;
    } else {
      expiringSoonCount += 1;
    }
  }

  const issues: DocumentValidityIssue[] = rowsInWindow.slice(0, input.limit).map((row) => ({
    uploadedDocumentId: row.id,
    analysisId: row.analysisId,
    analysisKind: row.analysis.kind,
    caseName: row.analysis.caseName,
    agency: row.analysis.agency,
    originalName: row.originalName,
    category: row.category,
    expiryDate: row.parsedExpiryDate,
    status: toStatus(row.parsedExpiryDate, input.now),
    daysUntilExpiry: toDaysUntilExpiry(row.parsedExpiryDate, input.now)
  }));

  return {
    expiredCount,
    expiringSoonCount,
    issues
  };
}

export function buildDocumentValidityHorizon(windowDays: number, now = new Date()) {
  return toHorizon(now, sanitizeWindowDays(windowDays));
}

export async function listUsersWithDocumentValidityAlerts(input?: {
  windowDays?: number;
  maxUsers?: number;
  userId?: string;
  planKey?: PlanKey;
}): Promise<DocumentValidityAlertUserTarget[]> {
  const windowDays = sanitizeWindowDays(input?.windowDays);
  const maxUsers = sanitizeMaxUsers(input?.maxUsers);
  const horizon = buildDocumentValidityHorizon(windowDays);

  const candidateUsers = await prisma.analysis.findMany({
    where: {
      userId: input?.userId ? input.userId : undefined,
      user: {
        role: "CUSTOMER",
        subscriptions: input?.planKey
          ? {
              some: {
                status: {
                  in: ["ACTIVE", "TRIALING"]
                },
                plan: {
                  key: input.planKey
                }
              }
            }
          : undefined
      },
      uploadedDocuments: {
        some: {
          category: {
            in: validityTrackedCategories
          },
          parsedExpiryDate: {
            lte: horizon
          }
        }
      }
    },
    select: {
      userId: true
    },
    distinct: ["userId"],
    take: maxUsers
  });

  if (candidateUsers.length === 0) {
    return [];
  }

  const users = await prisma.user.findMany({
    where: {
      id: {
        in: candidateUsers.map((item) => item.userId)
      }
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      whatsappNumber: true,
      emailVerifiedAt: true,
      businessProfile: {
        select: {
          cnpj: true
        }
      },
      subscriptions: {
        where: {
          status: {
            in: ["ACTIVE", "TRIALING"]
          }
        },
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

  const targets = users
    .map((user) => ({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      userPhone: user.phone ?? null,
      userWhatsappNumber: user.whatsappNumber ?? null,
      emailVerifiedAt: user.emailVerifiedAt,
      planKey: user.subscriptions[0]?.plan.key ?? null,
      tenantCnpj: user.businessProfile?.cnpj ?? null
    }))
    .sort((left, right) => left.userName.localeCompare(right.userName));

  const targetFlags = await Promise.all(
    targets.map(async (target) => {
      const currentRows = await listLatestValidityDocumentsForUser(target.userId);
      const hasActiveAlert = currentRows.some(
        (row) => row.parsedExpiryDate.getTime() <= horizon.getTime()
      );
      return {
        target,
        hasActiveAlert
      };
    })
  );

  return targetFlags
    .filter((entry) => entry.hasActiveAlert)
    .map((entry) => entry.target)
    .slice(0, maxUsers);
}

export async function getUserDocumentValiditySummary(input: {
  userId: string;
  windowDays?: number;
  limit?: number;
}): Promise<UserDocumentValiditySummary> {
  const windowDays = sanitizeWindowDays(input.windowDays);
  const limit = sanitizeLimit(input.limit);
  const now = new Date();
  const horizon = toHorizon(now, windowDays);
  const latestRows = await listLatestValidityDocumentsForUser(input.userId);
  const { expiredCount, expiringSoonCount, issues } = summarizeUserValidityFromRows({
    rows: latestRows,
    now,
    horizon,
    limit
  });

  return {
    windowDays,
    expiredCount,
    expiringSoonCount,
    totalAlerts: expiredCount + expiringSoonCount,
    issues
  };
}

export async function getAdminDocumentValiditySummary(input?: {
  windowDays?: number;
  limit?: number;
}): Promise<AdminDocumentValiditySummary> {
  const windowDays = sanitizeWindowDays(input?.windowDays);
  const limit = sanitizeLimit(input?.limit);
  const now = new Date();
  const horizon = toHorizon(now, windowDays);
  const dayWindow = toUtcDayWindow(now);
  const baseWhere = customerBaseWhere();

  const [
    expiredCount,
    expiringSoonCount,
    affectedUsersRows,
    expiredUsersRows,
    expiringSoonUsersRows,
    sentTodayRows,
    rows
  ] = await Promise.all([
    prisma.uploadedDocument.count({
      where: {
        ...baseWhere,
        parsedExpiryDate: {
          lt: now
        }
      }
    }),
    prisma.uploadedDocument.count({
      where: {
        ...baseWhere,
        parsedExpiryDate: {
          gte: now,
          lte: horizon
        }
      }
    }),
    prisma.analysis.findMany({
      where: {
        user: {
          role: "CUSTOMER"
        },
        uploadedDocuments: {
          some: {
            category: {
              in: validityTrackedCategories
            },
            parsedExpiryDate: {
              lte: horizon
            }
          }
        }
      },
      select: {
        userId: true
      },
      distinct: ["userId"]
    }),
    prisma.analysis.findMany({
      where: {
        user: {
          role: "CUSTOMER"
        },
        uploadedDocuments: {
          some: {
            category: {
              in: validityTrackedCategories
            },
            parsedExpiryDate: {
              lt: now
            }
          }
        }
      },
      select: {
        userId: true
      },
      distinct: ["userId"]
    }),
    prisma.analysis.findMany({
      where: {
        user: {
          role: "CUSTOMER"
        },
        uploadedDocuments: {
          some: {
            category: {
              in: validityTrackedCategories
            },
            parsedExpiryDate: {
              gte: now,
              lte: horizon
            }
          }
        }
      },
      select: {
        userId: true
      },
      distinct: ["userId"]
    }),
    prisma.userNotification.findMany({
      where: {
        type: "SYSTEM",
        title: DOCUMENT_VALIDITY_ALERT_NOTIFICATION_TITLE,
        createdAt: {
          gte: dayWindow.start,
          lt: dayWindow.end
        },
        user: {
          role: "CUSTOMER"
        }
      },
      select: {
        userId: true,
        metadata: true
      },
    }),
    prisma.uploadedDocument.findMany({
      where: {
        ...baseWhere,
        parsedExpiryDate: {
          lte: horizon
        }
      },
      orderBy: [
        {
          parsedExpiryDate: "asc"
        },
        {
          uploadedAt: "desc"
        }
      ],
      take: limit,
      select: {
        id: true,
        analysisId: true,
        originalName: true,
        category: true,
        parsedExpiryDate: true,
        analysis: {
          select: {
            kind: true,
            caseName: true,
            agency: true,
            userId: true,
            user: {
              select: {
                name: true,
                email: true,
                businessProfile: {
                  select: {
                    cnpj: true
                  }
                }
              }
            }
          }
        }
      }
    })
  ]);

  const affectedUserIds = new Set(affectedUsersRows.map((item) => item.userId));
  const expiredUserIds = new Set(expiredUsersRows.map((item) => item.userId));
  const expiringSoonUserIds = new Set(expiringSoonUsersRows.map((item) => item.userId));
  const sentTodayUserIds = new Set<string>();
  const reengagementTodayUserIds = new Set<string>();
  for (const row of sentTodayRows) {
    sentTodayUserIds.add(row.userId);
    if (readFollowUpLevel(row.metadata) === "D1") {
      reengagementTodayUserIds.add(row.userId);
    }
  }
  const usersToMapPlan = new Set<string>([...affectedUserIds, ...sentTodayUserIds]);

  const planRows =
    usersToMapPlan.size === 0
      ? []
      : await prisma.user.findMany({
          where: {
            id: {
              in: [...usersToMapPlan]
            }
          },
          select: {
            id: true,
            subscriptions: {
              where: {
                status: {
                  in: ["ACTIVE", "TRIALING"]
                }
              },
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

  const planByUserId = new Map<string, PlanKey>(
    planRows.map((row) => [row.id, row.subscriptions[0]?.plan.key ?? "FREE_TRIAL"])
  );
  const planAccumulator = new Map<
    PlanKey,
    {
      affectedUsers: number;
      expiredUsers: number;
      expiringSoonUsers: number;
      sentTodayUsers: number;
      reengagementTodayUsers: number;
    }
  >(
    defaultPlanOrder.map((planKey) => [
      planKey,
      {
        affectedUsers: 0,
        expiredUsers: 0,
        expiringSoonUsers: 0,
        sentTodayUsers: 0,
        reengagementTodayUsers: 0
      }
    ])
  );

  for (const userId of affectedUserIds) {
    const planKey = planByUserId.get(userId) ?? "FREE_TRIAL";
    const current = planAccumulator.get(planKey);
    if (current) {
      current.affectedUsers += 1;
    }
  }

  for (const userId of expiredUserIds) {
    const planKey = planByUserId.get(userId) ?? "FREE_TRIAL";
    const current = planAccumulator.get(planKey);
    if (current) {
      current.expiredUsers += 1;
    }
  }

  for (const userId of expiringSoonUserIds) {
    const planKey = planByUserId.get(userId) ?? "FREE_TRIAL";
    const current = planAccumulator.get(planKey);
    if (current) {
      current.expiringSoonUsers += 1;
    }
  }

  for (const userId of sentTodayUserIds) {
    const planKey = planByUserId.get(userId) ?? "FREE_TRIAL";
    const current = planAccumulator.get(planKey);
    if (current) {
      current.sentTodayUsers += 1;
    }
  }

  for (const userId of reengagementTodayUserIds) {
    const planKey = planByUserId.get(userId) ?? "FREE_TRIAL";
    const current = planAccumulator.get(planKey);
    if (current) {
      current.reengagementTodayUsers += 1;
    }
  }

  const planBreakdown = defaultPlanOrder.map((planKey) => {
    const metrics = planAccumulator.get(planKey) ?? {
      affectedUsers: 0,
      expiredUsers: 0,
      expiringSoonUsers: 0,
      sentTodayUsers: 0,
      reengagementTodayUsers: 0
    };

    const sendCoveragePercent =
      metrics.affectedUsers > 0
        ? Number(((metrics.sentTodayUsers / metrics.affectedUsers) * 100).toFixed(2))
        : 0;

    return {
      planKey,
      affectedUsers: metrics.affectedUsers,
      expiredUsers: metrics.expiredUsers,
      expiringSoonUsers: metrics.expiringSoonUsers,
      sentTodayUsers: metrics.sentTodayUsers,
      reengagementTodayUsers: metrics.reengagementTodayUsers,
      sendCoveragePercent
    };
  });

  const issues: AdminDocumentValidityIssue[] = rows
    .filter((row) => Boolean(row.parsedExpiryDate))
    .map((row) => {
      const expiryDate = row.parsedExpiryDate as Date;

      return {
        uploadedDocumentId: row.id,
        analysisId: row.analysisId,
        analysisKind: row.analysis.kind,
        caseName: row.analysis.caseName,
        agency: row.analysis.agency,
        originalName: row.originalName,
        category: row.category,
        expiryDate,
        status: toStatus(expiryDate, now),
        daysUntilExpiry: toDaysUntilExpiry(expiryDate, now),
        userId: row.analysis.userId,
        userName: row.analysis.user.name,
        userEmail: row.analysis.user.email,
        tenantCnpj: row.analysis.user.businessProfile?.cnpj ?? null
      };
    });

  return {
    windowDays,
    expiredCount,
    expiringSoonCount,
    totalAlerts: expiredCount + expiringSoonCount,
    affectedUsers: affectedUserIds.size,
    dispatchToday: {
      sentUsers: sentTodayUserIds.size,
      reengagementUsers: reengagementTodayUserIds.size,
      affectedUsers: affectedUserIds.size,
      coveragePercent:
        affectedUserIds.size > 0
          ? Number(((sentTodayUserIds.size / affectedUserIds.size) * 100).toFixed(2))
          : 0
    },
    planBreakdown,
    issues
  };
}
