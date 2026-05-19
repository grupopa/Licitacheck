import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import { sendEmail } from "@/server/notifications/email/email-service";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";
import type { UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { sendWhatsappMonitoringAlert } from "@/src/modules/monitoring-v2/services/whatsapp.service";

const alertLogger = logger.child({
  scope: "monitoring-v2-alert-service"
});

const monitoringEmailBatchMaxEvents = 12;

function titleBySeverity(event: UnifiedEvent) {
  if (event.severity === "critical") {
    return "Alerta critico de licitacao";
  }

  if (event.severity === "high") {
    return "Alerta prioritario de licitacao";
  }

  return "Atualizacao de monitoramento";
}

function severityWeight(event: UnifiedEvent) {
  if (event.severity === "critical") {
    return 4;
  }
  if (event.severity === "high") {
    return 3;
  }
  if (event.severity === "medium") {
    return 2;
  }
  return 1;
}

function buildEmailSubject(input: {
  leadEvent: UnifiedEvent;
  totalEvents: number;
}) {
  const event = input.leadEvent;
  const prefix =
    event.severity === "critical"
      ? "[CRITICO]"
      : event.severity === "high"
        ? "[ALTO]"
        : "[MONITORAMENTO]";

  if (input.totalEvents <= 1) {
    return `${prefix} ${event.portal.toUpperCase()} - nova atualizacao`;
  }

  return `${prefix} ${input.totalEvents} atualizacoes de monitoramento`;
}

function buildEmailPayload(input: {
  events: UnifiedEvent[];
  userName?: string | null;
}) {
  const orderedEvents = [...input.events].sort((left, right) => severityWeight(right) - severityWeight(left));
  const leadEvent = orderedEvents[0];
  if (!leadEvent) {
    return {
      subject: "[MONITORAMENTO] Atualizacao",
      text: "Detectamos atualizacoes no monitoramento. Acesse /monitoring para detalhes.",
      html: "<p>Detectamos atualizacoes no monitoramento. Acesse <strong>/monitoring</strong> para detalhes.</p>"
    };
  }

  const visibleEvents = orderedEvents.slice(0, monitoringEmailBatchMaxEvents);
  const hiddenCount = Math.max(0, orderedEvents.length - visibleEvents.length);

  const actionLine = leadEvent.detectedCompany
    ? "Acao recomendada: validar imediatamente no portal oficial."
    : "Acao recomendada: revisar as atualizacoes e confirmar necessidade operacional.";

  const lines = [
    `Ola${input.userName ? `, ${input.userName}` : ""}.`,
    "",
    `Detectamos ${orderedEvents.length} atualizacao(oes) no monitoramento de licitacoes:`,
    "",
    ...visibleEvents.flatMap((event, index) => {
      const block = [
        `${index + 1}. [${event.portal}] ${event.message}`,
        `   Severidade: ${event.severity} | Deteccao: ${event.detectedBy}`
      ];

      if (event.processId) {
        block.push(`   Processo: ${event.processId}`);
      }
      if (event.item) {
        block.push(`   Item/Lote: ${event.item}`);
      }
      if (event.sourceUrl) {
        block.push(`   Link: ${event.sourceUrl}`);
      }

      return block;
    }),
    hiddenCount > 0 ? `... e mais ${hiddenCount} atualizacao(oes).` : "",
    actionLine,
    "",
    "Acesse o painel para detalhes: /monitoring"
  ].filter((line) => line && line.trim().length > 0);

  const text = lines.join("\n");

  const htmlEvents = visibleEvents
    .map((event) => {
      return `
        <li style="margin-bottom:12px;padding:10px;border:1px solid #e5e7eb;border-radius:8px;">
          <p style="margin:0 0 6px 0;font-weight:600;color:#111827;">[${escapeHtml(event.portal)}] ${escapeHtml(event.message)}</p>
          <p style="margin:0 0 4px 0;color:#374151;font-size:13px;">Severidade: ${escapeHtml(event.severity)} | Deteccao: ${escapeHtml(event.detectedBy)}</p>
          ${event.processId ? `<p style="margin:0 0 4px 0;color:#4b5563;font-size:13px;">Processo: ${escapeHtml(event.processId)}</p>` : ""}
          ${event.item ? `<p style="margin:0 0 4px 0;color:#4b5563;font-size:13px;">Item/Lote: ${escapeHtml(event.item)}</p>` : ""}
          ${
            event.sourceUrl
              ? `<p style="margin:0;"><a href="${escapeAttribute(event.sourceUrl)}">${escapeHtml(event.sourceUrl)}</a></p>`
              : ""
          }
        </li>
      `;
    })
    .join("");

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111827">
      <p>Ola${input.userName ? `, <strong>${escapeHtml(input.userName)}</strong>` : ""}.</p>
      <p>Detectamos <strong>${orderedEvents.length}</strong> atualizacao(oes) no monitoramento de licitacoes.</p>
      <ul>
        <li><strong>Portal principal:</strong> ${escapeHtml(leadEvent.portal)}</li>
        <li><strong>Severidade principal:</strong> ${escapeHtml(leadEvent.severity)}</li>
        <li><strong>Deteccao principal:</strong> ${escapeHtml(leadEvent.detectedBy)}</li>
      </ul>
      <ol style="padding-left:18px;">${htmlEvents}</ol>
      ${hiddenCount > 0 ? `<p style="color:#4b5563;">... e mais ${hiddenCount} atualizacao(oes).</p>` : ""}
      <p>${escapeHtml(actionLine)}</p>
      <p>Acesse o painel para detalhes: <strong>/monitoring</strong></p>
    </div>
  `;

  return {
    subject: buildEmailSubject({
      leadEvent,
      totalEvents: orderedEvents.length
    }),
    text,
    html
  };
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttribute(value: string) {
  return escapeHtml(value);
}

type DeliveryChannel = "INAPP" | "EMAIL" | "WHATSAPP";

function buildDeliveryKey(eventId: string, channel: DeliveryChannel) {
  return `${eventId}:${channel}`;
}

function isUniqueDeliveryConstraintError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

async function loadAlreadySentDeliveryKeys(eventIds: string[]) {
  if (eventIds.length === 0) {
    return new Set<string>();
  }

  const rows = await prisma.monitoringAlertDelivery.findMany({
    where: {
      monitoringEventId: {
        in: eventIds
      },
      status: "SENT"
    },
    select: {
      monitoringEventId: true,
      channel: true
    }
  });

  return new Set(
    rows.map((row) => buildDeliveryKey(row.monitoringEventId, row.channel as DeliveryChannel))
  );
}

async function persistDeliveryRecord(input: {
  userId: string;
  eventId: string;
  channel: DeliveryChannel;
  provider?: string | null;
  status: "SENT" | "FAILED";
  sentAt?: Date | null;
  responseJson: Prisma.InputJsonValue;
}) {
  const payload = {
    userId: input.userId,
    monitoringEventId: input.eventId,
    channel: input.channel,
    provider: input.provider ?? undefined,
    status: input.status,
    sentAt: input.sentAt ?? null,
    responseJson: input.responseJson
  } satisfies Prisma.MonitoringAlertDeliveryUncheckedCreateInput;

  try {
    const existing = await prisma.monitoringAlertDelivery.findFirst({
      where: {
        monitoringEventId: input.eventId,
        channel: input.channel
      },
      select: {
        id: true,
        status: true
      }
    });

    if (existing) {
      await prisma.monitoringAlertDelivery.update({
        where: {
          id: existing.id
        },
        data: {
          provider: payload.provider ?? null,
          status: payload.status,
          sentAt: payload.sentAt ?? null,
          responseJson: payload.responseJson
        }
      });
      return;
    }

    await prisma.monitoringAlertDelivery.create({
      data: payload
    });
  } catch (error) {
    if (isUniqueDeliveryConstraintError(error)) {
      await prisma.monitoringAlertDelivery.updateMany({
        where: {
          monitoringEventId: input.eventId,
          channel: input.channel
        },
        data: {
          provider: payload.provider ?? null,
          status: payload.status,
          sentAt: payload.sentAt ?? null,
          responseJson: payload.responseJson
        }
      });
      return;
    }

    alertLogger.warn("Failed to persist monitoring delivery record.", {
      userId: input.userId,
      eventId: input.eventId,
      channel: input.channel,
      status: input.status,
      error
    });
  }
}

export async function dispatchMonitoringAlerts(input: {
  userId: string;
  events: Array<UnifiedEvent & { persistedId: string }>;
}) {
  if (input.events.length === 0) {
    return;
  }

  const monitoringItemIds = Array.from(
    new Set(
      input.events
        .map((event) => event.monitoringItemId)
        .filter((value): value is string => Boolean(value))
    )
  );

  const items = monitoringItemIds.length
    ? await prisma.monitoringItem.findMany({
        where: {
          userId: input.userId,
          id: {
            in: monitoringItemIds
          }
        },
        select: {
          id: true,
          alertChannels: true
        }
      })
    : [];

  const channelMap = new Map(items.map((item) => [item.id, item.alertChannels]));
  const alreadySentDeliveryKeys = await loadAlreadySentDeliveryKeys(
    input.events.map((event) => event.persistedId)
  );
  const sentInCurrentRun = new Set<string>();

  const stats = {
    sent: 0,
    failed: 0,
    skippedDuplicate: 0,
    byChannel: {
      INAPP: {
        sent: 0,
        failed: 0,
        skipped: 0
      },
      EMAIL: {
        sent: 0,
        failed: 0,
        skipped: 0
      },
      WHATSAPP: {
        sent: 0,
        failed: 0,
        skipped: 0
      }
    }
  };
  const emailDispatchQueue: Array<(UnifiedEvent & { persistedId: string })> = [];
  const queuedEmailEventIds = new Set<string>();

  const isDuplicateDelivery = (eventId: string, channel: DeliveryChannel) => {
    const key = buildDeliveryKey(eventId, channel);
    return alreadySentDeliveryKeys.has(key) || sentInCurrentRun.has(key);
  };

  const markDeliverySent = (eventId: string, channel: DeliveryChannel) => {
    sentInCurrentRun.add(buildDeliveryKey(eventId, channel));
  };

  const user = await prisma.user.findUnique({
    where: {
      id: input.userId
    },
    select: {
      name: true,
      phone: true,
      whatsappNumber: true,
      email: true
    }
  });

  for (const event of input.events) {
    const channels =
      event.monitoringItemId && channelMap.has(event.monitoringItemId)
        ? channelMap.get(event.monitoringItemId) ?? ["INAPP"]
        : ["INAPP"];

    if (channels.includes("INAPP")) {
      if (isDuplicateDelivery(event.persistedId, "INAPP")) {
        stats.skippedDuplicate += 1;
        stats.byChannel.INAPP.skipped += 1;
      } else {
        try {
          const notification = await createUserNotification({
            userId: input.userId,
            type: "SYSTEM",
            title: titleBySeverity(event),
            message: `[${event.portal}] ${event.message}`,
            linkUrl: "/monitoring",
            metadata: {
              source: event.source,
              severity: event.severity,
              processId: event.processId,
              eventType: event.eventType
            }
          });
          const notificationId = notification?.id ?? null;
          const sent = Boolean(notificationId);

          await persistDeliveryRecord({
            userId: input.userId,
            eventId: event.persistedId,
            channel: "INAPP",
            provider: "user-notification",
            status: sent ? "SENT" : "FAILED",
            sentAt: sent ? new Date() : null,
            responseJson: sent
              ? ({
                  notificationId
                } as const)
              : ({
                  reason: "NOTIFICATION_CREATE_FAILED"
                } as const)
          });

          if (sent) {
            markDeliverySent(event.persistedId, "INAPP");
            stats.sent += 1;
            stats.byChannel.INAPP.sent += 1;

            await prisma.monitoringEvent
              .update({
                where: {
                  id: event.persistedId
                },
                data: {
                  notificationSentAt: new Date()
                }
              })
              .catch((error) => {
                alertLogger.warn("Failed to update monitoring event after in-app delivery.", {
                  userId: input.userId,
                  eventId: event.persistedId,
                  error
                });
              });
          } else {
            stats.failed += 1;
            stats.byChannel.INAPP.failed += 1;
          }
        } catch (error) {
          stats.failed += 1;
          stats.byChannel.INAPP.failed += 1;

          await persistDeliveryRecord({
            userId: input.userId,
            eventId: event.persistedId,
            channel: "INAPP",
            provider: "user-notification",
            status: "FAILED",
            responseJson: {
              reason: "INAPP_DELIVERY_ERROR",
              error: error instanceof Error ? error.message : "UNKNOWN_INAPP_ERROR"
            }
          });

          alertLogger.warn("Failed to dispatch in-app monitoring alert.", {
            userId: input.userId,
            eventId: event.persistedId,
            error
          });
        }
      }
    }

    if (channels.includes("EMAIL")) {
      if (isDuplicateDelivery(event.persistedId, "EMAIL")) {
        stats.skippedDuplicate += 1;
        stats.byChannel.EMAIL.skipped += 1;
      } else if (!user?.email) {
        stats.failed += 1;
        stats.byChannel.EMAIL.failed += 1;

        await persistDeliveryRecord({
          userId: input.userId,
          eventId: event.persistedId,
          channel: "EMAIL",
          provider: serverEnv.EMAIL_DELIVERY_MODE,
          status: "FAILED",
          responseJson: {
            reason: "USER_EMAIL_MISSING"
          }
        });
      } else {
        if (!queuedEmailEventIds.has(event.persistedId)) {
          queuedEmailEventIds.add(event.persistedId);
          emailDispatchQueue.push(event);
        }
      }
    }

    if (
      channels.includes("WHATSAPP") &&
      (event.detectedCompany || event.severity === "critical" || event.severity === "high")
    ) {
      if (isDuplicateDelivery(event.persistedId, "WHATSAPP")) {
        stats.skippedDuplicate += 1;
        stats.byChannel.WHATSAPP.skipped += 1;
      } else {
        try {
          const whatsappResult = await sendWhatsappMonitoringAlert({
            event,
            userPhone: user?.phone,
            userWhatsappNumber: user?.whatsappNumber
          });
          const sent = whatsappResult.ok;

          await persistDeliveryRecord({
            userId: input.userId,
            eventId: event.persistedId,
            channel: "WHATSAPP",
            provider: whatsappResult.provider,
            status: sent ? "SENT" : "FAILED",
            sentAt: sent ? new Date() : null,
            responseJson: {
              delivered: whatsappResult.delivered,
              failed: whatsappResult.failed,
              skipped: whatsappResult.skipped,
              reason: whatsappResult.reason ?? null
            }
          });

          if (sent) {
            markDeliverySent(event.persistedId, "WHATSAPP");
            stats.sent += 1;
            stats.byChannel.WHATSAPP.sent += 1;

            await prisma.monitoringEvent
              .update({
                where: {
                  id: event.persistedId
                },
                data: {
                  whatsappSentAt: new Date()
                }
              })
              .catch((error) => {
                alertLogger.warn("Failed to update monitoring event after WhatsApp delivery.", {
                  userId: input.userId,
                  eventId: event.persistedId,
                  error
                });
              });
          } else {
            stats.failed += 1;
            stats.byChannel.WHATSAPP.failed += 1;
          }
        } catch (error) {
          stats.failed += 1;
          stats.byChannel.WHATSAPP.failed += 1;

          await persistDeliveryRecord({
            userId: input.userId,
            eventId: event.persistedId,
            channel: "WHATSAPP",
            provider: serverEnv.monitoringWhatsappProvider,
            status: "FAILED",
            responseJson: {
              reason: "WHATSAPP_DELIVERY_ERROR",
              error: error instanceof Error ? error.message : "UNKNOWN_WHATSAPP_ERROR"
            }
          });

          alertLogger.warn("Failed to dispatch WhatsApp monitoring alert.", {
            userId: input.userId,
            eventId: event.persistedId,
            error
          });
        }
      }
    }
  }

  if (user?.email && emailDispatchQueue.length > 0) {
    const payload = buildEmailPayload({
      events: emailDispatchQueue,
      userName: user.name
    });

    try {
      await sendEmail({
        to: user.email,
        subject: payload.subject,
        html: payload.html,
        text: payload.text
      });

      const sentAt = new Date();
      for (const event of emailDispatchQueue) {
        await persistDeliveryRecord({
          userId: input.userId,
          eventId: event.persistedId,
          channel: "EMAIL",
          provider: serverEnv.EMAIL_DELIVERY_MODE,
          status: "SENT",
          sentAt,
          responseJson: {
            to: user.email,
            batched: true,
            batchSize: emailDispatchQueue.length
          }
        });

        markDeliverySent(event.persistedId, "EMAIL");
        stats.sent += 1;
        stats.byChannel.EMAIL.sent += 1;
      }
    } catch (error) {
      for (const event of emailDispatchQueue) {
        stats.failed += 1;
        stats.byChannel.EMAIL.failed += 1;

        await persistDeliveryRecord({
          userId: input.userId,
          eventId: event.persistedId,
          channel: "EMAIL",
          provider: serverEnv.EMAIL_DELIVERY_MODE,
          status: "FAILED",
          responseJson: {
            to: user.email,
            batched: true,
            batchSize: emailDispatchQueue.length,
            error: error instanceof Error ? error.message : "UNKNOWN_EMAIL_ERROR"
          }
        });
      }

      alertLogger.warn("Failed to dispatch batched monitoring email alerts.", {
        userId: input.userId,
        batchSize: emailDispatchQueue.length,
        error
      });
    }
  }

  alertLogger.info("Monitoring alerts dispatched.", {
    userId: input.userId,
    count: input.events.length,
    sent: stats.sent,
    failed: stats.failed,
    skippedDuplicate: stats.skippedDuplicate,
    byChannel: stats.byChannel
  });
}
