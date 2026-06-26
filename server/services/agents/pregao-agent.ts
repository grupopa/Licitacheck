import { prisma } from "@/server/db";
import { emit, createEvent } from "@/server/events";
import type { AgentRunResult } from "./agent-interface";
import { BaseAgent } from "./agent-interface";

export class PregaoAgent extends BaseAgent {
  readonly id = "pregao-agent";
  readonly name = "Agente de Pregão";
  readonly description = "Monitora contratos ativos, alerta prazo de entrega e sugere ações.";
  readonly schedule = "0 6 * * *";

  async execute(): Promise<AgentRunResult> {
    const startTime = Date.now();
    this.log.info("Pregão agent starting", { agentId: this.id });

    const now = new Date();
    const soon = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    const activeContracts = await prisma.contract.findMany({
      where: {
        status: { in: ["ACTIVE", "SIGNED"] },
        currentDeliveryProgress: { lt: 100 },
      },
      include: {
        user: { select: { id: true, name: true } },
        opportunity: { select: { id: true, caseName: true } },
        deliveries: { orderBy: { createdAt: "desc" }, take: 1 },
      },
      take: 30,
    });

    let recordsProcessed = 0;
    let actionsTaken = 0;

    for (const contract of activeContracts) {
      recordsProcessed++;

      if (!contract.endDate) continue;

      const daysUntilEnd = Math.ceil(
        (contract.endDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)
      );

      const lastDelivery = contract.deliveries[0];
      const daysSinceLastDelivery = lastDelivery?.deliveryDate
        ? Math.ceil((now.getTime() - lastDelivery.deliveryDate.getTime()) / (24 * 60 * 60 * 1000))
        : null;

      const isStalled = daysSinceLastDelivery !== null && daysSinceLastDelivery > 21;
      const isUrgent = daysUntilEnd <= 14 && contract.currentDeliveryProgress < 80;

      if (!isStalled && !isUrgent) continue;

      const alertKey = `pregao_${contract.id}_${isStalled ? "stalled" : "urgent"}_${now.toISOString().slice(0, 10)}`;
      const existing = await prisma.userNotification.findFirst({
        where: {
          userId: contract.userId,
          metadata: { path: ["alertKey"], equals: alertKey },
        },
      });

      if (existing) continue;

      const message = isStalled
        ? `O contrato "${contract.opportunity.caseName}" está sem entregas há ${daysSinceLastDelivery} dias (${contract.currentDeliveryProgress}% concluído). Considere verificar o fornecedor.`
        : `O contrato "${contract.opportunity.caseName}" termina em ${daysUntilEnd} dias com apenas ${contract.currentDeliveryProgress}% de entrega.`;

      await prisma.userNotification.create({
        data: {
          userId: contract.userId,
          type: "SYSTEM",
          title: isStalled ? "Entrega estagnada" : "Prazo de entrega apertado",
          message,
          linkUrl: `/opportunities/${contract.opportunity.id}`,
          metadata: { alertKey, contractId: contract.id, progress: contract.currentDeliveryProgress },
        },
      });

      await emit(
        createEvent("contract.signed", {
          contractId: contract.id,
          opportunityId: contract.opportunity.id,
          daysUntilEnd,
          userId: contract.userId,
        }, contract.userId)
      );

      actionsTaken++;
    }

    const durationMs = Date.now() - startTime;

    this.log.info("Pregão agent completed", {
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
      message: `${recordsProcessed} contratos verificados, ${actionsTaken} alertas gerados.`,
      durationMs,
    };
  }
}
