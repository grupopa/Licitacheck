import { prisma } from "@/server/infra/database/db";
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
    let actionsTaken = 0;
    let recordsProcessed = 0;

    // Pre-fetch all existing notifications for O(1) lookup (fixes N+1)
    // Buscar todos os SYSTEM alerts e filtrar em memória
    const existingNotifications = await prisma.userNotification.findMany({
      where: {
        type: "SYSTEM",
      },
      select: { id: true, userId: true, metadata: true },
    }).then(notifications => 
      notifications.filter(n => (n.metadata as Record<string, unknown>)?.alertKey != null)
    );

    const existingAlertKeys = new Set(
      existingNotifications
        .filter(n => (n.metadata as Record<string, unknown>)?.alertKey)
        .map(n => `${n.userId}:${(n.metadata as Record<string, unknown>).alertKey}`)
    );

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

      // Filter docs that need notifications and batch create
      const docsNeedingNotification = docs.filter(doc => {
        const alertKey = `doc_${doc.id}_${daysBeforeExpiry}d`;
        return !existingAlertKeys.has(`${doc.userId}:${alertKey}`);
      });

      if (docsNeedingNotification.length > 0) {
        const notificationsToCreate = docsNeedingNotification.map(doc => ({
          userId: doc.userId,
          type: "SYSTEM" as const,
          title: `Documento vence em ${daysBeforeExpiry} ${daysBeforeExpiry === 1 ? "dia" : "dias"}`,
          message: `${doc.originalName} vence em ${doc.expiryDate?.toLocaleDateString("pt-BR")}. Renove antes do prazo.`,
          linkUrl: "/ferramentas/habilitacao",
          metadata: { alertKey: `doc_${doc.id}_${daysBeforeExpiry}d`, documentId: doc.id, daysBeforeExpiry },
        }));

        await prisma.userNotification.createMany({ data: notificationsToCreate });
        actionsTaken += notificationsToCreate.length;

        // Emit events in parallel
        await Promise.all(
          docsNeedingNotification.map(doc =>
            emit(
              createEvent(
                "document.expiring",
                { documentId: doc.id, category: doc.category, daysUntilExpiry: daysBeforeExpiry, userId: doc.userId },
                doc.userId
              )
            )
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

    if (expiredDocs.length > 0) {
      recordsProcessed += expiredDocs.length;
      await prisma.companyQualificationDocument.updateMany({
        where: { id: { in: expiredDocs.map(d => d.id) } },
        data: { validationStatus: "VENCIDO" },
      });
      actionsTaken += expiredDocs.length;
    }

    const durationMs = Date.now() - startTime;

    this.log.info("Compliance agent completed", {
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
      message: `${recordsProcessed} documentos verificados, ${actionsTaken} ações tomadas.`,
      durationMs,
    };
  }
}