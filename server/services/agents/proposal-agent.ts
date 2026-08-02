import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { emit, createEvent } from "@/server/events";
import type { AgentRunResult } from "./agent-interface";
import { BaseAgent } from "./agent-interface";

export class ProposalAgent extends BaseAgent {
  readonly id = "proposal-agent";
  readonly name = "Agente de Proposta";
  readonly description = "Quando decisão = PARTICIPAR, gera rascunho de proposta automaticamente.";
  readonly schedule = "0 */4 * * *";

  async execute(): Promise<AgentRunResult> {
    const startTime = Date.now();
    this.log.info("Proposal agent starting", { agentId: this.id });

    const approvedAnalyses = await prisma.analysis.findMany({
      where: {
        opportunityPipelineStage: "APROVADA",
        proposals: { none: {} },
      },
      include: {
        opportunityAssessment: { select: { executiveStatus: true, procurementObject: true } },
        user: { select: { id: true, name: true } },
        proposals: { select: { id: true, status: true, userId: true } },
      },
      take: 20,
    });

    let actionsTaken = 0;

    // Pre-fetch all proposal profiles in one query
    const userIds = [...new Set(approvedAnalyses.map(a => a.userId))];
    const profiles = await prisma.proposalProfile.findMany({
      where: { userId: { in: userIds } },
    });
    const profileByUserId = new Map(profiles.map(p => [p.userId, p]));

    for (const analysis of approvedAnalyses) {
      const existingDraft = analysis.proposals.find(
        p => p.userId === analysis.userId && p.status === "DRAFT"
      );
      if (existingDraft) continue;

      const proposalProfile = profileByUserId.get(analysis.userId);
      if (!proposalProfile) continue;

      const proposalNumber = `RASCUNHO-${analysis.id.slice(-6)}`;

      await prisma.proposal.create({
        data: {
          opportunityId: analysis.id,
          userId: analysis.userId,
          proposalNumber,
          status: "DRAFT",
          template: "COMPLETE",
          biddingIdentityLabel: analysis.publicBiddingLabel,
          biddingModality: analysis.publicBiddingModality,
          buyingUnit: analysis.pncpBuyerUnit,
          location: analysis.pncpLocation,
          pncpControlNumber: analysis.pncpControlNumber,
          administrativeProcess: analysis.editalNumber,
          estimatedValue: analysis.pncpEstimatedValue,
          disputeMode: analysis.pncpDisputeMode,
          priceRegistration: analysis.pncpPriceRegistration,
          simplesNational: proposalProfile.simplesNational,
          icmsHighlight: proposalProfile.icmsHighlight,
          validity: proposalProfile.defaultValidity,
          deliveryDeadline: proposalProfile.defaultDeliveryDeadline,
          warranty: proposalProfile.defaultWarranty,
          paymentTerms: proposalProfile.defaultPaymentTerms,
        },
      });

      actionsTaken++;

      await prisma.userNotification.create({
        data: {
          userId: analysis.userId,
          type: "ANALYSIS_CREATED",
          title: "Rascunho de proposta criado",
          message: `Criamos um rascunho de proposta para "${analysis.caseName}". Revise e complete antes do prazo.`,
          linkUrl: `/opportunities/${analysis.id}/proposal`,
          metadata: { agentId: this.id, analysisId: analysis.id },
        },
      });

      await emit(
        createEvent("proposal.generated", { analysisId: analysis.id, userId: analysis.userId }, analysis.userId)
      );
    }

    const durationMs = Date.now() - startTime;

    this.log.info("Proposal agent completed", {
      agentId: this.id,
      recordsProcessed: approvedAnalyses.length,
      actionsTaken,
      durationMs,
    });

    return {
      agentId: this.id,
      success: true,
      recordsProcessed: approvedAnalyses.length,
      actionsTaken,
      alertsGenerated: 0,
      message: `${approvedAnalyses.length} análises verificadas, ${actionsTaken} rascunhos criados.`,
      durationMs,
    };
  }
}