import { prisma } from "@/server/db";
import { emit, createEvent } from "@/server/events";
import type { AgentRunResult } from "./agent-interface";
import { BaseAgent } from "./agent-interface";

const ALERT_DAYS = [30, 15, 7, 1];

export class ComplianceAgent extends BaseAgent {
  readonly id = "compliance-agent";
  readonly name = "Agente de Compliance";
  readonly description = "Verifica certidões diariamente e alerta antes do vencimento (30/15/7/1 dias).";
  readonly schedule = "0 8 * * *";

  async execute(): Promise<AgentRunResult> {
    const startTime = Date.now();
    this.log.info("Compliance agent starting", { agentId: this.id });

    const now = new Date();
    const alertsGenerated = 0;
    let recordsProcessed = 0;
    let actionsTaken = 0;

    for (const daysBeforeExpiry of ALERT_DAYS) {
      const windowEnd = new Date(now.getTime() + daysBeforeExpiry * 24 * 60 * 60 * 1000);
      const windowStart = new Date(now.getTime() + (daysBeforeExpiry - 1) * 24 * 60 * 60 * 1000);

      const docs = await prisma.companyQualificationDocument.findMany({
        where: {
          expiryDate: {
            gte: windowStart,
            lt: windowEnd,
          },
          validationStatus: { not: "VENCIDO" },
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              businessProfile: { select: { companyName: true } },
            },
          },
        },
      });

      recordsProcessed += docs.length;

      for (const doc of docs) {
        const alertKey = `doc_${doc.id}_${daysBeforeExpiry}d`;
        const existing = await prisma.userNotification.findFirst({
          where: {
            userId: doc.userId,
            metadata: { path: ["alertKey"], equals: alertKey },
          },
        });

        if (existing) continue;

        await prisma.userNotification.create({
          data: {
            userId: doc.userId,
            type: "SYSTEM",
            title: `Documento vence em ${daysBeforeExpiry} ${daysBeforeExpiry === 1 ? "dia" : "dias"}`,
            message: `${doc.originalName} vence em ${doc.expiryDate?.toLocaleDateString("pt-BR")}. Renove antes do prazo.`,
            linkUrl: "/ferramentas/habilitacao",
            metadata: { alertKey, documentId: doc.id, daysBeforeExpiry },
          },
        });

        actionsTaken++;

        await emit(
          createEvent(
            "document.expiring",
            {
              documentId: doc.id,
              category: doc.category,
              daysUntilExpiry: daysBeforeExpiry,
              userId: doc.userId,
            },
            doc.userId
          )
        );
      }
    }

    const expiredDocs = await prisma.companyQualificationDocument.findMany({
      where: {
        expiryDate: { lt: now },
        validationStatus: { not: "VENCIDO" },
      },
    });

    recordsProcessed += expiredDocs.length;

    for (const doc of expiredDocs) {
      await prisma.companyQualificationDocument.update({
        where: { id: doc.id },
        data: { validationStatus: "VENCIDO" },
      });
      actionsTaken++;
    }

    const durationMs = Date.now() - startTime;

    this.log.info("Compliance agent completed", {
      agentId: this.id,
      recordsProcessed,
      actionsTaken,
      alertsGenerated,
      durationMs,
    });

    return {
      agentId: this.id,
      success: true,
      recordsProcessed,
      actionsTaken,
      alertsGenerated,
      message: `${recordsProcessed} documentos verificados, ${actionsTaken} ações tomadas.`,
      durationMs,
    };
  }
}