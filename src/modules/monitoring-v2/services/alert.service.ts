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
  for (const event of input.events) {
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

    if (event.severity === "critical" || event.severity === "high") {
      const whatsappResult = await sendWhatsappMonitoringAlert({
        event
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
