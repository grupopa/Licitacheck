import { prisma } from "@/server/infra/database/db";
import { emit, createEvent } from "@/server/events";
import type { AgentRunResult } from "./agent-interface";
import { BaseAgent } from "./agent-interface";

export class PricingAgent extends BaseAgent {
  readonly id = "pricing-agent";
  readonly name = "Agente de Precificação";
  readonly description = "Processa jobs de precificação na fila e alerta conclusão.";
  readonly schedule = "*/10 * * * *";

  async execute(): Promise<AgentRunResult> {
    const startTime = Date.now();
    this.log.info("Pricing agent starting", { agentId: this.id });

    const now = new Date();
    const queuedJobs = await prisma.pricingJob.findMany({
      where: {
        status: { in: ["QUEUED", "RETRY"] },
        nextAttemptAt: { lte: now },
      },
      include: {
        user: { select: { id: true, name: true } },
        analysis: { select: { id: true, caseName: true } },
      },
      orderBy: { createdAt: "asc" },
      take: 10,
    });

    let recordsProcessed = 0;
    let actionsTaken = 0;

    for (const job of queuedJobs) {
      recordsProcessed++;

      if (job.attemptCount >= job.maxAttempts) {
        await prisma.pricingJob.update({
          where: { id: job.id },
          data: { status: "FAILED", lastError: "Max attempts exceeded" },
        });

        await prisma.userNotification.create({
          data: {
            userId: job.userId,
            type: "SYSTEM",
            title: "Precificação falhou",
            message: `O job de precificação para "${job.analysis.caseName}" atingiu o limite de tentativas.`,
            linkUrl: `/opportunities/${job.analysisId}`,
            metadata: { alertKey: `pricing_fail_${job.id}`, jobId: job.id },
          },
        });

        actionsTaken++;
        continue;
      }

      await prisma.pricingJob.update({
        where: { id: job.id },
        data: {
          status: "PROCESSING",
          attemptCount: job.attemptCount + 1,
          startedAt: now,
        },
      });

      try {
        const priceRefs = await prisma.priceReference.findMany({
          where: { analysisId: job.analysisId, editalItemId: job.editalItemId ?? undefined },
          orderBy: { confidence: "desc" },
          take: 5,
        });

        const hasSuggestions = await prisma.priceSuggestionGroup.findFirst({
          where: { analysisId: job.analysisId, editalItemId: job.editalItemId ?? undefined },
        });

        if (!hasSuggestions && priceRefs.length > 0) {
          const avgPrice = Math.round(
            priceRefs.reduce((acc, ref) => acc + ref.priceCents, 0) / priceRefs.length
          );

          await prisma.priceSuggestionGroup.create({
            data: {
              userId: job.userId,
              analysisId: job.analysisId,
              editalItemId: job.editalItemId ?? "",
              sourceGroup: "MANUAL_QUOTE",
              averagePriceCents: avgPrice,
              recommendedPriceCents: avgPrice,
              lowestPriceCents: priceRefs[0]?.priceCents ?? avgPrice,
              highestPriceCents: priceRefs[priceRefs.length - 1]?.priceCents ?? avgPrice,
              confidence: 0.6,
              referencesCount: priceRefs.length,
              metadata: { agentId: this.id, jobAttempt: job.attemptCount + 1 },
            },
          });
        }

        await prisma.pricingJob.update({
          where: { id: job.id },
          data: { status: "COMPLETED", finishedAt: new Date() },
        });

        await emit(
          createEvent("analysis.completed", {
            analysisId: job.analysisId,
            userId: job.userId,
          }, job.userId)
        );

        actionsTaken++;
      } catch (error) {
        const nextAttemptAt = new Date(now.getTime() + (job.attemptCount + 1) * 60 * 1000);
        await prisma.pricingJob.update({
          where: { id: job.id },
          data: {
            status: "RETRY",
            lastError: error instanceof Error ? error.message : String(error),
            nextAttemptAt,
          },
        });
      }
    }

    const durationMs = Date.now() - startTime;

    this.log.info("Pricing agent completed", {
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
      message: `${recordsProcessed} jobs processados, ${actionsTaken} concluídos.`,
      durationMs,
    };
  }
}
