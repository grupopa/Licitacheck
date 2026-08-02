import type { PlanKey } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { sendEmail } from "@/server/infra/notifications/email/email-service";
import {
  DOCUMENT_VALIDITY_ALERT_DEFAULT_ISSUE_PREVIEW_LIMIT,
  DOCUMENT_VALIDITY_ALERT_NOTIFICATION_TITLE
} from "@/server/services/compliance/document-validity-alert-constants";
import {
  getUserDocumentValiditySummary,
  listUsersWithDocumentValidityAlerts,
  type DocumentValidityAlertUserTarget
} from "@/server/services/compliance/document-validity-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import { buildUnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { sendWhatsappMonitoringAlert } from "@/src/modules/monitoring-v2/services/whatsapp.service";

const validityAlertLogger = logger.child({
  scope: "document-validity-alert-service"
});

const notificationTitle = DOCUMENT_VALIDITY_ALERT_NOTIFICATION_TITLE;
const defaultIssuePreviewLimit = DOCUMENT_VALIDITY_ALERT_DEFAULT_ISSUE_PREVIEW_LIMIT;

type UserDispatchResult = {
  sent: boolean;
  notificationSent: boolean;
  emailSent: boolean;
  whatsappSent: boolean;
  reengagementD1: boolean;
  skippedReason?: string;
};

type DispatchNotificationStatus = {
  alreadySentToday: boolean;
  notifiedYesterday: boolean;
};

export type DocumentValidityAlertDispatchResult = {
  windowDays: number;
  dayKey: string;
  lockAcquired: boolean;
  lockSkipped: boolean;
  processedUsers: number;
  sentUsers: number;
  skippedUsers: number;
  failedUsers: number;
  reengagementUsers: number;
  notificationSentUsers: number;
  emailSentUsers: number;
  whatsappSentUsers: number;
};

const advisoryLockKey = "document_validity_daily_alert_dispatch";

async function tryAcquireDispatchLock() {
  const rows = await prisma.$queryRaw<Array<{ locked: boolean }>>`
    SELECT pg_try_advisory_lock(hashtext(${advisoryLockKey})) AS locked
  `;

  return rows[0]?.locked === true;
}

async function releaseDispatchLock() {
  await prisma.$queryRaw`
    SELECT pg_advisory_unlock(hashtext(${advisoryLockKey}))
  `;
}

function clampMaxUsers(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return serverEnv.DOCUMENT_VALIDITY_ALERT_MAX_USERS;
  }

  return Math.min(Math.max(Math.trunc(value), 1), 5_000);
}

function buildDayKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function buildUtcDayWindow(now = new Date(), dayOffset = 0) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  if (dayOffset !== 0) {
    start.setUTCDate(start.getUTCDate() + dayOffset);
  }

  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);

  return { start, end };
}

async function loadNotificationDispatchStatus(userIds: string[], now = new Date()) {
  if (userIds.length === 0) {
    return new Map<string, DispatchNotificationStatus>();
  }

  const todayWindow = buildUtcDayWindow(now);
  const yesterdayWindow = buildUtcDayWindow(now, -1);
  const windowStart = yesterdayWindow.start;
  const windowEnd = todayWindow.end;

  const rows = await prisma.userNotification.findMany({
    where: {
      userId: {
        in: userIds
      },
      type: "SYSTEM",
      title: notificationTitle,
      createdAt: {
        gte: windowStart,
        lt: windowEnd
      }
    },
    select: {
      userId: true,
      createdAt: true
    }
  });

  const todayUserIds = new Set<string>();
  const yesterdayUserIds = new Set<string>();

  for (const row of rows) {
    const createdAtMs = row.createdAt.getTime();
    if (
      createdAtMs >= todayWindow.start.getTime() &&
      createdAtMs < todayWindow.end.getTime()
    ) {
      todayUserIds.add(row.userId);
      continue;
    }

    if (
      createdAtMs >= yesterdayWindow.start.getTime() &&
      createdAtMs < yesterdayWindow.end.getTime()
    ) {
      yesterdayUserIds.add(row.userId);
    }
  }

  const statusMap = new Map<string, DispatchNotificationStatus>();
  for (const userId of userIds) {
    statusMap.set(userId, {
      alreadySentToday: todayUserIds.has(userId),
      notifiedYesterday: yesterdayUserIds.has(userId)
    });
  }

  return statusMap;
}

function formatIssueStatus(daysUntilExpiry: number) {
  if (daysUntilExpiry < 0) {
    return `Vencido há ${Math.abs(daysUntilExpiry)} dia(s)`;
  }

  if (daysUntilExpiry === 0) {
    return "Vence hoje";
  }

  return `Vence em ${daysUntilExpiry} dia(s)`;
}

function trimText(value: string, maxLength: number) {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildNotificationMessage(input: {
  expiredCount: number;
  expiringSoonCount: number;
  windowDays: number;
  reengagementD1: boolean;
}) {
  if (input.reengagementD1 && input.expiredCount > 0) {
    return `Lembrete D+1: ${input.expiredCount} documento(s) seguem vencido(s). Regularize com prioridade para reduzir risco de desclassificação.`;
  }

  if (input.expiredCount > 0) {
    return `${input.expiredCount} documento(s) vencido(s) e ${input.expiringSoonCount} próximo(s) do vencimento nos próximos ${input.windowDays} dias.`;
  }

  return `${input.expiringSoonCount} documento(s) vencendo nos próximos ${input.windowDays} dias.`;
}

function buildEmailPayload(input: {
  recipientName: string;
  summaryMessage: string;
  isReengagementD1: boolean;
  issues: Array<{
    originalName: string;
    caseName: string;
    agency: string;
    daysUntilExpiry: number;
    expiryDate: Date;
  }>;
  appBaseUrl: string;
}) {
  const issueLines = input.issues
    .map(
      (issue) =>
        `- ${issue.originalName} | ${formatIssueStatus(issue.daysUntilExpiry)} | validade ${issue.expiryDate.toLocaleDateString("pt-BR")} | ${issue.caseName} (${issue.agency})`
    )
    .join("\n");

  const issueHtml = input.issues
    .map(
      (issue) =>
        `<li><strong>${escapeHtml(issue.originalName)}</strong> · ${escapeHtml(
          formatIssueStatus(issue.daysUntilExpiry)
        )} · validade ${escapeHtml(issue.expiryDate.toLocaleDateString("pt-BR"))}<br/><span style="color:#64748b;">${escapeHtml(
          issue.caseName
        )} (${escapeHtml(issue.agency)})</span></li>`
    )
    .join("");

  const safeName = escapeHtml(input.recipientName || "cliente");
  const safeSummary = escapeHtml(input.summaryMessage);
  const dashboardUrl = `${input.appBaseUrl.replace(/\/+$/, "")}/dashboard`;

  return {
    subject: input.isReengagementD1
      ? "LicitaCheck: lembrete D+1 de regularização documental"
      : "LicitaCheck: alerta de validade documental",
    text: [
      `Olá, ${input.recipientName || "cliente"}.`,
      "",
      input.summaryMessage,
      "",
      "Documentos priorizados:",
      issueLines || "- Nenhum item listado.",
      "",
      `Abra o Início para regularizar: ${dashboardUrl}`
    ].join("\n"),
    html: [
      `<p>Olá, <strong>${safeName}</strong>.</p>`,
      `<p>${safeSummary}</p>`,
      "<p>Documentos priorizados:</p>",
      `<ul>${issueHtml || "<li>Nenhum item listado.</li>"}</ul>`,
      `<p><a href=\"${escapeHtml(dashboardUrl)}\" style=\"display:inline-block;padding:10px 16px;border-radius:999px;background:#2563EB;color:#ffffff;text-decoration:none;font-weight:600;\">Abrir Início</a></p>`
    ].join("")
  };
}

async function dispatchForUser(input: {
  target: DocumentValidityAlertUserTarget;
  notificationStatus: DispatchNotificationStatus;
  windowDays: number;
  force: boolean;
  dryRun: boolean;
}): Promise<UserDispatchResult> {
  const summary = await getUserDocumentValiditySummary({
    userId: input.target.userId,
    windowDays: input.windowDays,
    limit: defaultIssuePreviewLimit
  });

  if (summary.totalAlerts === 0) {
    return {
      sent: false,
      notificationSent: false,
      emailSent: false,
      whatsappSent: false,
      reengagementD1: false,
      skippedReason: "no-alerts"
    };
  }

  if (!input.force) {
    if (input.notificationStatus.alreadySentToday) {
      return {
        sent: false,
        notificationSent: false,
        emailSent: false,
        whatsappSent: false,
        reengagementD1: false,
        skippedReason: "already-sent-today"
      };
    }
  }

  const reengagementD1 =
    summary.expiredCount > 0 && input.notificationStatus.notifiedYesterday;

  if (input.dryRun) {
    return {
      sent: true,
      notificationSent: false,
      emailSent: false,
      whatsappSent: false,
      reengagementD1
    };
  }

  const summaryMessage = buildNotificationMessage({
    expiredCount: summary.expiredCount,
    expiringSoonCount: summary.expiringSoonCount,
    windowDays: summary.windowDays,
    reengagementD1
  });

  let notificationSent = false;
  let emailSent = false;
  let whatsappSent = false;

  const notification = await createUserNotification({
    userId: input.target.userId,
    type: "SYSTEM",
    title: notificationTitle,
    message: trimText(summaryMessage, 580),
    linkUrl: "/dashboard",
    metadata: {
      scope: "document-validity",
      expiredCount: summary.expiredCount,
      expiringSoonCount: summary.expiringSoonCount,
      totalAlerts: summary.totalAlerts,
      windowDays: summary.windowDays,
      followUpLevel: reengagementD1 ? "D1" : "INITIAL",
      issues: summary.issues.slice(0, defaultIssuePreviewLimit).map((issue) => ({
        uploadedDocumentId: issue.uploadedDocumentId,
        analysisId: issue.analysisId,
        originalName: issue.originalName,
        daysUntilExpiry: issue.daysUntilExpiry
      }))
    }
  });

  notificationSent = Boolean(notification?.id);

  if (serverEnv.DOCUMENT_VALIDITY_ALERT_EMAIL_ENABLED && input.target.emailVerifiedAt) {
    const payload = buildEmailPayload({
      recipientName: input.target.userName,
      summaryMessage,
      isReengagementD1: reengagementD1,
      issues: summary.issues,
      appBaseUrl: serverEnv.APP_BASE_URL
    });

    try {
      await sendEmail({
        to: input.target.userEmail,
        subject: payload.subject,
        text: payload.text,
        html: payload.html
      });
      emailSent = true;
    } catch (error) {
      validityAlertLogger.warn("Failed to send document validity e-mail alert.", {
        userId: input.target.userId,
        to: input.target.userEmail,
        error
      });
    }
  }

  if (serverEnv.DOCUMENT_VALIDITY_ALERT_WHATSAPP_ENABLED) {
    const whatsappEvent = buildUnifiedEvent({
      source: "api",
      portal: "licitacheck-documentos",
      eventType: "notification",
      title: notificationTitle,
      description: summaryMessage,
      message: summaryMessage,
      detectedCompany: true,
      detectedBy: "keyword",
      severity: summary.expiredCount > 0 ? "critical" : "high",
      sourceUrl: `${serverEnv.APP_BASE_URL.replace(/\/+$/, "")}/dashboard`,
      rawData: {
        windowDays: summary.windowDays,
        expiredCount: summary.expiredCount,
        expiringSoonCount: summary.expiringSoonCount,
        followUpLevel: reengagementD1 ? "D1" : "INITIAL"
      }
    });

    const whatsappResult = await sendWhatsappMonitoringAlert({
      event: whatsappEvent,
      userPhone: input.target.userPhone,
      userWhatsappNumber: input.target.userWhatsappNumber
    });

    whatsappSent = whatsappResult.delivered > 0;

    if (!whatsappResult.ok && !whatsappResult.skipped) {
      validityAlertLogger.warn("Document validity WhatsApp alert failed.", {
        userId: input.target.userId,
        provider: whatsappResult.provider,
        failed: whatsappResult.failed
      });
    }
  }

  return {
    sent: notificationSent || emailSent || whatsappSent,
    notificationSent,
    emailSent,
    whatsappSent,
    reengagementD1
  };
}

export async function dispatchDailyDocumentValidityAlerts(input?: {
  userId?: string;
  force?: boolean;
  dryRun?: boolean;
  maxUsers?: number;
  planKey?: PlanKey;
  windowDays?: number;
  skipLock?: boolean;
}): Promise<DocumentValidityAlertDispatchResult> {
  const windowDays = Math.min(
    Math.max(Math.trunc(input?.windowDays ?? serverEnv.DOCUMENT_VALIDITY_ALERT_WINDOW_DAYS), 1),
    120
  );
  const maxUsers = clampMaxUsers(input?.maxUsers);
  const now = new Date();
  const dayKey = buildDayKey(now);
  const shouldUseLock = input?.skipLock !== true;
  let lockAcquired = false;

  if (shouldUseLock) {
    lockAcquired = await tryAcquireDispatchLock();

    if (!lockAcquired) {
      validityAlertLogger.info("Document validity alert dispatch skipped due to lock contention.", {
        dayKey,
        userId: input?.userId ?? null
      });

      return {
        windowDays,
        dayKey,
        lockAcquired: false,
        lockSkipped: true,
        processedUsers: 0,
        sentUsers: 0,
        skippedUsers: 0,
        failedUsers: 0,
        reengagementUsers: 0,
        notificationSentUsers: 0,
        emailSentUsers: 0,
        whatsappSentUsers: 0
      };
    }
  } else {
    lockAcquired = true;
  }

  try {
    const targets = await listUsersWithDocumentValidityAlerts({
      userId: input?.userId,
      planKey: input?.planKey,
      maxUsers,
      windowDays
    });
    const notificationStatusMap = await loadNotificationDispatchStatus(
      targets.map((item) => item.userId),
      now
    );

    let processedUsers = 0;
    let sentUsers = 0;
    let skippedUsers = 0;
    let failedUsers = 0;
    let reengagementUsers = 0;
    let notificationSentUsers = 0;
    let emailSentUsers = 0;
    let whatsappSentUsers = 0;

    for (const target of targets) {
      processedUsers += 1;

      try {
        const result = await dispatchForUser({
          target,
          notificationStatus: notificationStatusMap.get(target.userId) ?? {
            alreadySentToday: false,
            notifiedYesterday: false
          },
          windowDays,
          force: input?.force === true,
          dryRun: input?.dryRun === true
        });

        if (result.sent) {
          sentUsers += 1;
        } else {
          skippedUsers += 1;
        }

        if (result.notificationSent) {
          notificationSentUsers += 1;
        }
        if (result.emailSent) {
          emailSentUsers += 1;
        }
        if (result.whatsappSent) {
          whatsappSentUsers += 1;
        }
        if (result.reengagementD1) {
          reengagementUsers += 1;
        }

        if (result.skippedReason) {
          validityAlertLogger.info("Document validity alert skipped for user.", {
            userId: target.userId,
            reason: result.skippedReason
          });
        }
      } catch (error) {
        failedUsers += 1;
        validityAlertLogger.error("Document validity alert dispatch failed for user.", {
          userId: target.userId,
          error
        });
      }
    }

    return {
      windowDays,
      dayKey,
      lockAcquired,
      lockSkipped: false,
      processedUsers,
      sentUsers,
      skippedUsers,
      failedUsers,
      reengagementUsers,
      notificationSentUsers,
      emailSentUsers,
      whatsappSentUsers
    };
  } finally {
    if (shouldUseLock && lockAcquired) {
      await releaseDispatchLock().catch((error) => {
        validityAlertLogger.warn("Failed to release document validity advisory lock.", {
          error
        });
      });
    }
  }
}
