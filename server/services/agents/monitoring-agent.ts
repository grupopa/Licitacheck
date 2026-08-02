import { prisma } from "@/server/infra/database/db";
import { emit, createEvent } from "@/server/events";
import type { AgentRunResult } from "./agent-interface";
import { BaseAgent } from "./agent-interface";

export class MonitoringAgent extends BaseAgent {
  readonly id = "monitoring-agent";
  readonly name = "Agente de Monitoramento";
  readonly description = "Verifica itens monitorados com poll agendado e alerta novidades.";
  readonly schedule = "0 */2 * * *";

  async execute(): Promise<AgentRunResult> {
    const startTime = Date.now();
    this.log.info("Monitoring agent starting", { agentId: this.id });

    const now = new Date();
    const dueItems = await prisma.monitoringItem.findMany({
      where: {
        status: "ACTIVE",
        nextPollAt: { lte: now },
      },
      include: {
        user: { select: { id: true } },
        portalConnection: { select: { status: true } },
      },
      take: 50,
    });

    let recordsProcessed = 0;
    let actionsTaken = 0;

    for (const item of dueItems) {
      if (item.portalConnection.status !== "ACTIVE") {
        await prisma.monitoringItem.update({
          where: { id: item.id },
          data: { renewalRequired: true, nextPollAt: new Date(now.getTime() + 6 * 60 * 60 * 1000) },
        });
        continue;
      }

      recordsProcessed++;

      const lastChecked = item.lastCheckedAt ?? new Date(0);
      const recentEvents = await prisma.monitoringEvent.findMany({
        where: {
          monitoringItemId: item.id,
          eventTimestamp: { gte: lastChecked },
        },
        orderBy: { eventTimestamp: "desc" },
        take: 10,
      });

      await prisma.monitoringItem.update({
        where: { id: item.id },
        data: {
          lastCheckedAt: now,
          lastSuccessAt: now,
          nextPollAt: new Date(now.getTime() + 2 * 60 * 60 * 1000),
          failureCount: 0,
          noChangeCycles: recentEvents.length === 0 ? item.noChangeCycles + 1 : 0,
        },
      });

      if (recentEvents.length > 0) {
        await prisma.userNotification.create({
          data: {
            userId: item.userId,
            type: "SYSTEM",
            title: `Novidades em "${item.title ?? item.portal}"`,
            message: `${recentEvents.length} evento(s) novo(s) detectado(s).`,
            linkUrl: "/monitoring",
            metadata: { alertKey: `mon_${item.id}_${now.getTime()}`, itemId: item.id, eventCount: recentEvents.length },
          },
        });

        await emit(
          createEvent("pipeline.stage.changed", {
            analysisId: item.id,
            fromStage: "MONITORING",
            toStage: "MONITORING",
            userId: item.userId,
          }, item.userId)
        );

        actionsTaken++;
      }
    }

    const durationMs = Date.now() - startTime;

    this.log.info("Monitoring agent completed", {
      agentId: this.id,
      recordsProcessed,
      actionsTaken,
      durationMs,
    });

    return {
      agentId: this.id,
      success: true,
      recordsProcessed,
      actionsTaken,
      alertsGenerated: actionsTaken,
      message: `${recordsProcessed} itens verificados, ${actionsTaken} com novidades.`,
      durationMs,
    };
  }
}
