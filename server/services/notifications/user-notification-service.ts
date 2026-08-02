import { Prisma } from "@prisma/client";

import type {
  UserNotificationItem,
  UserNotificationListResult,
  UserNotificationType
} from "@/types/notifications";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

const notificationLogger = logger.child({
  scope: "user-notification-service"
});

const notificationListCacheTtlMs = 20_000;
const notificationListCache = new Map<
  string,
  {
    expiresAt: number;
    result: UserNotificationListResult;
  }
>();

function isNotificationStorageUnavailable(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === "P2021" || error.code === "P2022")
  );
}

function toNotificationItem(record: {
  id: string;
  type: UserNotificationType | "REPORT_READY";
  title: string;
  message: string;
  linkUrl: string | null;
  readAt: Date | null;
  createdAt: Date;
}): UserNotificationItem {
  return {
    id: record.id,
    type: record.type === "REPORT_READY" ? "ANALYSIS_UPDATED" : record.type,
    title: record.title,
    message: record.message,
    linkUrl: record.linkUrl,
    actionUrl: record.linkUrl,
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

function buildNotificationListCacheKey(input: {
  userId: string;
  page: number;
  pageSize: number;
}) {
  return `${input.userId}:${input.page}:${input.pageSize}`;
}

export function invalidateUserNotificationListCache(userId: string) {
  for (const key of notificationListCache.keys()) {
    if (key.startsWith(`${userId}:`)) {
      notificationListCache.delete(key);
    }
  }
}

export async function listUserNotifications(input: {
  userId: string;
  page?: number;
  pageSize?: number;
}): Promise<UserNotificationListResult> {
  const page = clamp(input.page ?? 1, 1, 200);
  const pageSize = clamp(input.pageSize ?? 20, 5, 50);
  const skip = (page - 1) * pageSize;
  const cacheKey = buildNotificationListCacheKey({
    userId: input.userId,
    page,
    pageSize
  });
  const cached = notificationListCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  if (cached) {
    notificationListCache.delete(cacheKey);
  }

  try {
    const items = await prisma.userNotification.findMany({
      where: {
        userId: input.userId
      },
      orderBy: {
        createdAt: "desc"
      },
      skip,
      take: pageSize + 1,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        linkUrl: true,
        readAt: true,
        createdAt: true
      }
    });
    const hasMore = items.length > pageSize;
    const visibleItems = hasMore ? items.slice(0, pageSize) : items;
    const result = {
      items: visibleItems.map((item) => toNotificationItem(item)),
      unreadCount: visibleItems.filter((item) => item.readAt === null).length,
      total: skip + visibleItems.length + (hasMore ? 1 : 0),
      page,
      pageSize,
      hasMore
    };

    notificationListCache.set(cacheKey, {
      expiresAt: Date.now() + notificationListCacheTtlMs,
      result
    });

    return result;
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
        pageSize,
        hasMore: false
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
      invalidateUserNotificationListCache(input.userId);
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
        message: "Notificação não encontrada para este usuário.",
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

    invalidateUserNotificationListCache(userId);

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
    const notification = await prisma.userNotification.create({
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

    invalidateUserNotificationListCache(input.userId);

    return notification;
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
