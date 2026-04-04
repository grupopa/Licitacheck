import { prisma } from "@/server/db";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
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
      phone: true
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
          sentAt: notification?.id ? new Date() : null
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
          provider: "webhook",
          status: whatsappResult.ok ? "SENT" : "FAILED",
          sentAt: whatsappResult.ok ? new Date() : null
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
