import { Prisma } from "@prisma/client";

import type {
  UserNotificationItem,
  UserNotificationListResult,
  UserNotificationType
} from "@/types/notifications";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";

const notificationLogger = logger.child({
  scope: "user-notification-service"
});

function isNotificationStorageUnavailable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function toNotificationItem(record: {
  id: string;
  type: UserNotificationType;
  title: string;
  message: string;
  linkUrl: string | null;
  metadata: Prisma.JsonValue | null;
  readAt: Date | null;
  createdAt: Date;
}): UserNotificationItem {
  return {
    id: record.id,
    type: record.type,
    title: record.title,
    message: record.message,
    linkUrl: record.linkUrl,
    metadata:
      record.metadata && typeof record.metadata === "object" && !Array.isArray(record.metadata)
        ? (record.metadata as Record<string, unknown>)
        : null,
    readAt: record.readAt ? record.readAt.toISOString() : null,
    createdAt: record.createdAt.toISOString()
  };
}

function clamp(value: number, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return min;
  }

  return Math.min(Math.max(Math.trunc(value), min), max);
}

function normalizeText(value: string, maxLength: number) {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

export async function listUserNotifications(input: {
  userId: string;
  page?: number;
  pageSize?: number;
}): Promise<UserNotificationListResult> {
  const page = clamp(input.page ?? 1, 1, 200);
  const pageSize = clamp(input.pageSize ?? 20, 5, 50);
  const skip = (page - 1) * pageSize;

  try {
    const [items, total, unreadCount] = await Promise.all([
      prisma.userNotification.findMany({
        where: {
          userId: input.userId
        },
        orderBy: {
          createdAt: "desc"
        },
        skip,
        take: pageSize,
        select: {
          id: true,
          type: true,
          title: true,
          message: true,
          linkUrl: true,
          metadata: true,
          readAt: true,
          createdAt: true
        }
      }),
      prisma.userNotification.count({
        where: {
          userId: input.userId
        }
      }),
      prisma.userNotification.count({
        where: {
          userId: input.userId,
          readAt: null
        }
      })
    ]);

    return {
      items: items.map((item) => toNotificationItem(item)),
      unreadCount,
      total,
      page,
      pageSize
    };
  } catch (error) {
    if (isNotificationStorageUnavailable(error)) {
      notificationLogger.warn("Notification table unavailable while listing notifications.", {
        userId: input.userId,
        error
      });
      return {
        items: [],
        unreadCount: 0,
        total: 0,
        page,
        pageSize
      };
    }

    throw error;
  }
}

export async function getUserUnreadNotificationCount(userId: string) {
  try {
    return await prisma.userNotification.count({
      where: {
        userId,
        readAt: null
      }
    });
  } catch (error) {
    if (isNotificationStorageUnavailable(error)) {
      notificationLogger.warn("Notification table unavailable while counting unread notifications.", {
        userId,
        error
      });
      return 0;
    }

    throw error;
  }
}

export async function markUserNotificationAsRead(input: {
  userId: string;
  notificationId: string;
}) {
  try {
    const updated = await prisma.userNotification.updateMany({
      where: {
        id: input.notificationId,
        userId: input.userId,
        readAt: null
      },
      data: {
        readAt: new Date()
      }
    });

    if (updated.count > 0) {
      return {
        ok: true
      };
    }

    const exists = await prisma.userNotification.findFirst({
      where: {
        id: input.notificationId,
        userId: input.userId
      },
      select: {
        id: true
      }
    });

    if (!exists) {
      throw new AppError({
        message: "Notificacao nao encontrada para este usuario.",
        code: "NOTIFICATION_NOT_FOUND",
        statusCode: 404,
        exposeMessage: true
      });
    }

    return {
      ok: true
    };
  } catch (error) {
    if (isNotificationStorageUnavailable(error)) {
      notificationLogger.warn("Notification table unavailable while marking notification as read.", {
        userId: input.userId,
        notificationId: input.notificationId,
        error
      });
      return {
        ok: true
      };
    }

    throw error;
  }
}

export async function markAllUserNotificationsAsRead(userId: string) {
  try {
    const result = await prisma.userNotification.updateMany({
      where: {
        userId,
        readAt: null
      },
      data: {
        readAt: new Date()
      }
    });

    return {
      ok: true,
      updatedCount: result.count
    };
  } catch (error) {
    if (isNotificationStorageUnavailable(error)) {
      notificationLogger.warn("Notification table unavailable while marking all as read.", {
        userId,
        error
      });
      return {
        ok: true,
        updatedCount: 0
      };
    }

    throw error;
  }
}

export async function createUserNotification(input: {
  userId: string;
  type: UserNotificationType;
  title: string;
  message: string;
  linkUrl?: string | null;
  metadata?: Prisma.InputJsonValue;
}) {
  const title = normalizeText(input.title, 140);
  const message = normalizeText(input.message, 600);
  const linkUrl = input.linkUrl?.trim() ? input.linkUrl.trim() : null;

  if (!title || !message) {
    return null;
  }

  try {
    return await prisma.userNotification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title,
        message,
        linkUrl,
        metadata: input.metadata
      },
      select: {
        id: true
      }
    });
  } catch (error) {
    if (isNotificationStorageUnavailable(error)) {
      notificationLogger.warn("Notification table unavailable while creating notification.", {
        userId: input.userId,
        type: input.type,
        error
      });
      return null;
    }

    notificationLogger.warn("Failed to create user notification.", {
      userId: input.userId,
      type: input.type,
      error
    });
    return null;
  }
}
