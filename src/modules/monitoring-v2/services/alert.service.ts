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

function titleBySeverity(event: UnifiedEvent) {
  if (event.severity === "critical") {
    return "Alerta critico de licitacao";
  }

  if (event.severity === "high") {
    return "Alerta prioritario de licitacao";
  }

  return "Atualizacao de monitoramento";
}

function buildEmailSubject(event: UnifiedEvent) {
  const prefix =
    event.severity === "critical"
      ? "[CRITICO]"
      : event.severity === "high"
        ? "[ALTO]"
        : "[MONITORAMENTO]";

  return `${prefix} ${event.portal.toUpperCase()} - nova atualizacao`;
}

function buildEmailPayload(input: {
  event: UnifiedEvent;
  userName?: string | null;
}) {
  const sourceUrlLine = input.event.sourceUrl ? `Link: ${input.event.sourceUrl}` : "";
  const processLine = input.event.processId ? `Processo: ${input.event.processId}` : "";
  const itemLine = input.event.item ? `Item/Lote: ${input.event.item}` : "";
  const actionLine = input.event.detectedCompany
    ? "Acao recomendada: validar imediatamente no portal oficial."
    : "Acao recomendada: revisar a atualizacao e confirmar necessidade operacional.";

  const lines = [
    `Ola${input.userName ? `, ${input.userName}` : ""}.`,
    "",
    "Detectamos uma atualizacao no monitoramento de licitacoes:",
    `Portal: ${input.event.portal}`,
    `Severidade: ${input.event.severity}`,
    `Deteccao: ${input.event.detectedBy}`,
    "",
    `Mensagem: ${input.event.message}`,
    sourceUrlLine,
    processLine,
    itemLine,
    "",
    actionLine,
    "",
    "Acesse o painel para detalhes: /monitoring"
  ].filter(Boolean);

  const text = lines.join("\n");

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#111827">
      <p>Ola${input.userName ? `, <strong>${escapeHtml(input.userName)}</strong>` : ""}.</p>
      <p>Detectamos uma atualizacao no monitoramento de licitacoes:</p>
      <ul>
        <li><strong>Portal:</strong> ${escapeHtml(input.event.portal)}</li>
        <li><strong>Severidade:</strong> ${escapeHtml(input.event.severity)}</li>
        <li><strong>Deteccao:</strong> ${escapeHtml(input.event.detectedBy)}</li>
      </ul>
      <p><strong>Mensagem:</strong> ${escapeHtml(input.event.message)}</p>
      ${
        input.event.sourceUrl
          ? `<p><strong>Link:</strong> <a href="${escapeAttribute(input.event.sourceUrl)}">${escapeHtml(input.event.sourceUrl)}</a></p>`
          : ""
      }
      ${input.event.processId ? `<p><strong>Processo:</strong> ${escapeHtml(input.event.processId)}</p>` : ""}
      ${input.event.item ? `<p><strong>Item/Lote:</strong> ${escapeHtml(input.event.item)}</p>` : ""}
      <p>${escapeHtml(actionLine)}</p>
      <p>Acesse o painel para detalhes: <strong>/monitoring</strong></p>
    </div>
  `;

  return {
    subject: buildEmailSubject(input.event),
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

export async function dispatchMonitoringAlerts(input: {
  userId: string;
  events: Array<UnifiedEvent & { persistedId: string }>;
}) {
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
  const user = await prisma.user.findUnique({
    where: {
      id: input.userId
    },
    select: {
      name: true,
      phone: true,
      email: true
    }
  });

  for (const event of input.events) {
    const channels =
      event.monitoringItemId && channelMap.has(event.monitoringItemId)
        ? channelMap.get(event.monitoringItemId) ?? ["INAPP"]
        : ["INAPP"];

    if (channels.includes("INAPP")) {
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

      await prisma.monitoringAlertDelivery.create({
        data: {
          userId: input.userId,
          monitoringEventId: event.persistedId,
          channel: "INAPP",
          provider: "user-notification",
          status: notification?.id ? "SENT" : "FAILED",
          sentAt: notification?.id ? new Date() : null,
          responseJson: notification?.id
            ? ({
                notificationId: notification.id
              } as const)
            : ({
                reason: "NOTIFICATION_CREATE_FAILED"
              } as const)
        }
      });

      if (notification?.id) {
        await prisma.monitoringEvent.update({
          where: {
            id: event.persistedId
          },
          data: {
            notificationSentAt: new Date()
          }
        });
      }
    }

    if (channels.includes("EMAIL")) {
      if (!user?.email) {
        await prisma.monitoringAlertDelivery.create({
          data: {
            userId: input.userId,
            monitoringEventId: event.persistedId,
            channel: "EMAIL",
            provider: serverEnv.EMAIL_DELIVERY_MODE,
            status: "FAILED",
            responseJson: {
              reason: "USER_EMAIL_MISSING"
            }
          }
        });
      } else {
        const payload = buildEmailPayload({
          event,
          userName: user.name
        });

        try {
          await sendEmail({
            to: user.email,
            subject: payload.subject,
            html: payload.html,
            text: payload.text
          });

          await prisma.monitoringAlertDelivery.create({
            data: {
              userId: input.userId,
              monitoringEventId: event.persistedId,
              channel: "EMAIL",
              provider: serverEnv.EMAIL_DELIVERY_MODE,
              status: "SENT",
              sentAt: new Date(),
              responseJson: {
                to: user.email
              }
            }
          });
        } catch (error) {
          await prisma.monitoringAlertDelivery.create({
            data: {
              userId: input.userId,
              monitoringEventId: event.persistedId,
              channel: "EMAIL",
              provider: serverEnv.EMAIL_DELIVERY_MODE,
              status: "FAILED",
              responseJson: {
                to: user.email,
                error: error instanceof Error ? error.message : "UNKNOWN_EMAIL_ERROR"
              }
            }
          });
        }
      }
    }

    if (
      channels.includes("WHATSAPP") &&
      (event.detectedCompany || event.severity === "critical" || event.severity === "high")
    ) {
      const whatsappResult = await sendWhatsappMonitoringAlert({
        event,
        userPhone: user?.phone
      });

      await prisma.monitoringAlertDelivery.create({
        data: {
          userId: input.userId,
          monitoringEventId: event.persistedId,
          channel: "WHATSAPP",
          provider: whatsappResult.provider,
          status: whatsappResult.ok ? "SENT" : "FAILED",
          sentAt: whatsappResult.ok ? new Date() : null,
          responseJson: {
            delivered: whatsappResult.delivered,
            failed: whatsappResult.failed,
            skipped: whatsappResult.skipped,
            reason: whatsappResult.reason ?? null
          }
        }
      });

      if (whatsappResult.ok) {
        await prisma.monitoringEvent.update({
          where: {
            id: event.persistedId
          },
          data: {
            whatsappSentAt: new Date()
          }
        });
      }
    }
  }

  alertLogger.info("Monitoring alerts dispatched.", {
    userId: input.userId,
    count: input.events.length
  });
}
