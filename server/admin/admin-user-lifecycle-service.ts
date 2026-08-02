import { randomBytes } from "crypto";
import { type PlanKey, type UserRole } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { hashPassword } from "@/server/auth/password";
import { createUserSession } from "@/server/auth/session";
import {
  isSuperAdminUser,
  listBlockedUserIds,
  setUserBlockedState
} from "@/server/admin/admin-access-service";

type UserSubscriptionSnapshot = {
  planKey: PlanKey;
  planName: string;
  status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED";
  currentPeriodEnd: Date;
};

export type AdminManagedUserRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  createdAt: Date;
  emailVerifiedAt: Date | null;
  companyName: string | null;
  companyCnpj: string | null;
  plan: UserSubscriptionSnapshot | null;
  analysesCount: number;
  activeSessions: number;
  lastSessionAt: Date | null;
  isBlocked: boolean;
};

export type AdminManagedUsersSummary = {
  total: number;
  blocked: number;
  active: number;
  admins: number;
  customers: number;
  withTrial: number;
};

function generateTemporaryPassword() {
  return `Lici!${randomBytes(6).toString("base64url")}A9`;
}

export async function listManagedUsersForAdmin() {
  const now = new Date();
  const users = await prisma.user.findMany({
    orderBy: {
      createdAt: "desc"
    },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      createdAt: true,
      emailVerifiedAt: true,
      companyName: true,
      businessProfile: {
        select: {
          cnpj: true
        }
      },
      subscriptions: {
        where: {
          status: {
            in: ["ACTIVE", "TRIALING", "PAST_DUE", "CANCELED"]
          }
        },
        orderBy: {
          currentPeriodEnd: "desc"
        },
        take: 1,
        include: {
          plan: {
            select: {
              key: true,
              name: true
            }
          }
        }
      },
      _count: {
        select: {
          analyses: true
        }
      }
    }
  });

  if (users.length === 0) {
    return {
      rows: [],
      summary: {
        total: 0,
        blocked: 0,
        active: 0,
        admins: 0,
        customers: 0,
        withTrial: 0
      } satisfies AdminManagedUsersSummary
    };
  }

  const userIds = users.map((user) => user.id);
  const [blockedIds, sessionActivity] = await Promise.all([
    listBlockedUserIds(),
    prisma.userSession.groupBy({
      by: ["userId"],
      where: {
        userId: {
          in: userIds
        },
        expiresAt: {
          gt: now
        }
      },
      _count: {
        _all: true
      },
      _max: {
        createdAt: true
      }
    })
  ]);

  const sessionByUserId = new Map<
    string,
    {
      activeSessions: number;
      lastSessionAt: Date | null;
    }
  >();

  for (const item of sessionActivity) {
    sessionByUserId.set(item.userId, {
      activeSessions: item._count._all,
      lastSessionAt: item._max.createdAt ?? null
    });
  }

  const rows: AdminManagedUserRow[] = users.map((user) => {
    const latestSubscription = user.subscriptions[0] ?? null;
    const sessionInfo = sessionByUserId.get(user.id);

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone ?? null,
      role: user.role,
      createdAt: user.createdAt,
      emailVerifiedAt: user.emailVerifiedAt,
      companyName: user.companyName ?? null,
      companyCnpj: user.businessProfile?.cnpj ?? null,
      plan: latestSubscription
        ? {
            planKey: latestSubscription.plan.key,
            planName: latestSubscription.plan.name,
            status: latestSubscription.status,
            currentPeriodEnd: latestSubscription.currentPeriodEnd
          }
        : null,
      analysesCount: user._count.analyses,
      activeSessions: sessionInfo?.activeSessions ?? 0,
      lastSessionAt: sessionInfo?.lastSessionAt ?? null,
      isBlocked: blockedIds.has(user.id)
    };
  });

  const summary: AdminManagedUsersSummary = {
    total: rows.length,
    blocked: rows.filter((row) => row.isBlocked).length,
    active: rows.filter((row) => row.activeSessions > 0).length,
    admins: rows.filter((row) => row.role === "ADMIN").length,
    customers: rows.filter((row) => row.role === "CUSTOMER").length,
    withTrial: rows.filter((row) => row.plan?.status === "TRIALING").length
  };

  return {
    rows,
    summary
  };
}

export async function forceLogoutUserSessions(input: { userId: string }) {
  const result = await prisma.userSession.deleteMany({
    where: {
      userId: input.userId
    }
  });

  return {
    revokedSessions: result.count
  };
}

export async function blockUserByAdmin(input: { userId: string }) {
  await setUserBlockedState({
    userId: input.userId,
    blocked: true
  });
  const forceLogout = await forceLogoutUserSessions({
    userId: input.userId
  });

  return {
    blocked: true,
    revokedSessions: forceLogout.revokedSessions
  };
}

export async function unblockUserByAdmin(input: { userId: string }) {
  await setUserBlockedState({
    userId: input.userId,
    blocked: false
  });

  return {
    blocked: false
  };
}

export async function resetUserPasswordByAdmin(input: {
  userId: string;
  newPassword?: string | null;
}) {
  const nextPassword = input.newPassword?.trim() || generateTemporaryPassword();
  const passwordHash = await hashPassword(nextPassword);

  const user = await prisma.user.update({
    where: {
      id: input.userId
    },
    data: {
      passwordHash
    },
    select: {
      id: true,
      email: true
    }
  });

  const forceLogout = await forceLogoutUserSessions({
    userId: input.userId
  });

  return {
    user,
    password: nextPassword,
    revokedSessions: forceLogout.revokedSessions
  };
}

export async function deleteUserByAdmin(input: {
  actorUserId: string;
  targetUserId: string;
}) {
  if (input.actorUserId === input.targetUserId) {
    throw new AppError({
      message: "Você não pode excluir seu próprio usuário.",
      code: "ADMIN_SELF_DELETE_FORBIDDEN",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const targetUser = await prisma.user.findUnique({
    where: {
      id: input.targetUserId
    },
    select: {
      id: true,
      role: true
    }
  });

  if (!targetUser) {
    throw new AppError({
      message: "Usuário não encontrado.",
      code: "USER_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  if (targetUser.role === "ADMIN") {
    const [isActorSuperAdmin, adminCount] = await Promise.all([
      isSuperAdminUser(input.actorUserId),
      prisma.user.count({
        where: {
          role: "ADMIN"
        }
      })
    ]);

    if (!isActorSuperAdmin) {
      throw new AppError({
        message: "Apenas SUPER_ADMIN pode excluir usuário administrador.",
        code: "ADMIN_DELETE_REQUIRES_SUPER_ADMIN",
        statusCode: 403,
        exposeMessage: true
      });
    }

    if (adminCount <= 1) {
      throw new AppError({
        message: "Não é permitido excluir o último administrador.",
        code: "LAST_ADMIN_DELETE_FORBIDDEN",
        statusCode: 400,
        exposeMessage: true
      });
    }
  }

  await prisma.user.delete({
    where: {
      id: input.targetUserId
    }
  });

  await setUserBlockedState({
    userId: input.targetUserId,
    blocked: false
  });

  return {
    deleted: true
  };
}

export async function createUserImpersonationSession(input: {
  actorUserId: string;
  targetUserId: string;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  if (input.actorUserId === input.targetUserId) {
    throw new AppError({
      message: "Você já está autenticado neste usuário.",
      code: "IMPERSONATE_SAME_USER",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const isActorSuperAdmin = await isSuperAdminUser(input.actorUserId);
  if (!isActorSuperAdmin) {
    throw new AppError({
      message: "Apenas SUPER_ADMIN pode executar impersonate.",
      code: "IMPERSONATE_SUPER_ADMIN_REQUIRED",
      statusCode: 403,
      exposeMessage: true
    });
  }

  const targetUser = await prisma.user.findUnique({
    where: {
      id: input.targetUserId
    },
    select: {
      id: true
    }
  });

  if (!targetUser) {
    throw new AppError({
      message: "Usuário alvo não encontrado.",
      code: "IMPERSONATE_TARGET_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  if (await isSuperAdminUser(targetUser.id)) {
    throw new AppError({
      message: "Não é permitido impersonar outro SUPER_ADMIN.",
      code: "IMPERSONATE_SUPER_ADMIN_FORBIDDEN",
      statusCode: 403,
      exposeMessage: true
    });
  }

  return createUserSession({
    userId: targetUser.id,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress
  });
}
