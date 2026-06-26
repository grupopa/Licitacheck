import { prisma } from "@/server/db";
import { emit, createEvent } from "@/server/events";
import type { AgentRunResult } from "./agent-interface";
import { BaseAgent } from "./agent-interface";

export class ContractAgent extends BaseAgent {
  readonly id = "contract-agent";
  readonly name = "Agente de Contrato";
  readonly description = "Agenda aditivos, medições, vencimentos; alerta cláusulas críticas.";
  readonly schedule = "0 7 * * *";

  async execute(): Promise<AgentRunResult> {
    const startTime = Date.now();
    this.log.info("Contract agent starting", { agentId: this.id });

    const now = new Date();
    const soon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const contracts = await prisma.contract.findMany({
      where: {
        status: { in: ["ACTIVE", "SIGNED"] },
        endDate: { lte: soon },
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        opportunity: { select: { id: true, caseName: true } },
      },
    });

    let recordsProcessed = contracts.length;
    let actionsTaken = 0;

    for (const contract of contracts) {
      const daysUntilEnd = contract.endDate
        ? Math.ceil((contract.endDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
        : null;

      if (daysUntilEnd === null) continue;

      const alertKey = `contract_${contract.id}_ending_${daysUntilEnd}d`;
      const existing = await prisma.userNotification.findFirst({
        where: {
          userId: contract.userId,
          metadata: { path: ["alertKey"], equals: alertKey },
        },
      });

      if (existing) continue;

      if ([30, 15, 7, 1].includes(daysUntilEnd)) {
        await prisma.userNotification.create({
          data: {
            userId: contract.userId,
            type: "SYSTEM",
            title: `Contrato vence em ${daysUntilEnd} ${daysUntilEnd === 1 ? "dia" : "dias"}`,
            message: `O contrato "${contract.opportunity.caseName}" termina em ${contract.endDate?.toLocaleDateString("pt-BR")}. Considere solicitar aditivo ou planejar o encerramento.`,
            linkUrl: `/opportunities/${contract.opportunity.id}`,
            metadata: { alertKey, contractId: contract.id, daysUntilEnd },
          },
        });

        actionsTaken++;

        await emit(
          createEvent(
            "contract.signed",
            { contractId: contract.id, opportunityId: contract.opportunity.id, daysUntilEnd, userId: contract.userId },
            contract.userId
          )
        );
      }
    }

    const overduePayments = await prisma.paymentSchedule.findMany({
      where: {
        status: "PENDENTE",
        dueDate: { lt: now },
      },
      include: {
        contract: {
          include: {
            opportunity: { select: { id: true, caseName: true } },
          },
        },
      },
    });

    recordsProcessed += overduePayments.length;

    for (const payment of overduePayments) {
      const alertKey = `payment_${payment.id}_overdue`;
      const existing = await prisma.userNotification.findFirst({
        where: {
          userId: payment.userId,
          metadata: { path: ["alertKey"], equals: alertKey },
        },
      });

      if (existing) continue;

      await prisma.userNotification.create({
        data: {
          userId: payment.userId,
          type: "SYSTEM",
          title: "Pagamento atrasado",
          message: `A parcela ${payment.installmentNumber} de ${payment.contract.opportunity.caseName} venceu em ${payment.dueDate.toLocaleDateString("pt-BR")}.`,
          linkUrl: `/opportunities/${payment.contract.opportunity.id}`,
          metadata: { alertKey, paymentId: payment.id },
        },
      });

      actionsTaken++;
    }

    const durationMs = Date.now() - startTime;

    this.log.info("Contract agent completed", {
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
      message: `${recordsProcessed} contratos/pagamentos verificados, ${actionsTaken} alertas gerados.`,
      durationMs,
    };
  }
}