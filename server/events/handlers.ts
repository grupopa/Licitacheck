import { on, type EventPayload } from "./event-bus";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import type { OpportunityPipelineStage } from "@prisma/client";

const handlersLog = logger.child({ scope: "event-handlers" });

export function registerCoreEventHandlers() {
  on("analysis.completed", handleAnalysisCompleted);
  on("decision.made", handleDecisionMade);
  on("contract.signed", handleContractSigned);
  on("pipeline.stage.changed", handlePipelineStageChanged);
  on("document.expiring", handleDocumentExpiring);
  on("kit.generated", handleKitGenerated);
  on("payment.received", handlePaymentReceived);
  on("proposal.generated", handleProposalGenerated);
  on("feedback.submitted", handleFeedbackSubmitted);

  handlersLog.info("Core event handlers registered");
}

async function handleAnalysisCompleted(event: EventPayload) {
  const { analysisId, userId } = event.payload as {
    analysisId: string;
    userId: string;
  };

  handlersLog.info("Analysis completed", { analysisId, userId });

  try {
    await prisma.userNotification.create({
      data: {
        userId,
        type: "ANALYSIS_CREATED",
        title: "Análise concluída",
        message: "Sua análise de oportunidade está pronta para revisão.",
        linkUrl: `/opportunities/${analysisId}`,
        metadata: { eventAnalysisId: analysisId },
      },
    });
  } catch (error) {
    handlersLog.error("Failed to create notification for analysis.completed", {
      error: error instanceof Error ? error.message : String(error),
      analysisId,
      userId,
    });
  }
}

async function handleDecisionMade(event: EventPayload) {
  const { analysisId, decision, userId } = event.payload as {
    analysisId: string;
    decision: string;
    userId: string;
  };

  handlersLog.info("Decision made", { analysisId, decision, userId });

  const stageMap: Record<string, OpportunityPipelineStage> = {
    PARTICIPAR: "APROVADA",
    "PARTICIPAR COM ATENCAO": "APROVADA",
    "NAO PARTICIPAR": "DESCARTADA",
    "PEDIR ESCLARECIMENTO": "EM_ANALISE",
    IMPUGNAR: "EM_ANALISE",
  };

  const newStage = stageMap[decision];
  if (newStage) {
    try {
      await prisma.analysis.update({
        where: { id: analysisId },
        data: { opportunityPipelineStage: newStage },
      });
    } catch (error) {
      handlersLog.error("Failed to update pipeline stage on decision", {
        error: error instanceof Error ? error.message : String(error),
        analysisId,
        decision,
      });
    }
  }

  try {
    const analysis = await prisma.analysis.findUnique({
      where: { id: analysisId },
      select: { caseName: true },
    });

    await prisma.userNotification.create({
      data: {
        userId,
        type: "SYSTEM",
        title: `Decisão: ${decision}`,
        message: `Decisão registrada para "${analysis?.caseName ?? analysisId}": ${decision}.`,
        linkUrl: `/opportunities/${analysisId}`,
        metadata: { eventAnalysisId: analysisId, decision },
      },
    });
  } catch (error) {
    handlersLog.error("Failed to create notification for decision.made", {
      error: error instanceof Error ? error.message : String(error),
      analysisId,
    });
  }
}

async function handleContractSigned(event: EventPayload) {
  const { opportunityId, userId, daysUntilEnd } = event.payload as {
    opportunityId: string;
    userId: string;
    daysUntilEnd?: number;
  };

  handlersLog.info("Contract signed", { opportunityId, userId, daysUntilEnd });

  try {
    const analysis = await prisma.analysis.findUnique({
      where: { id: opportunityId },
      select: { caseName: true },
    });

    const message = daysUntilEnd !== undefined
      ? `O contrato "${analysis?.caseName ?? opportunityId}" vence em ${daysUntilEnd} dias.`
      : `Contrato assinado para "${analysis?.caseName ?? opportunityId}".`;

    await prisma.userNotification.create({
      data: {
        userId,
        type: "SYSTEM",
        title: "Contrato atualizado",
        message,
        linkUrl: `/opportunities/${opportunityId}`,
        metadata: { eventOpportunityId: opportunityId, daysUntilEnd },
      },
    });
  } catch (error) {
    handlersLog.error("Failed to create notification for contract.signed", {
      error: error instanceof Error ? error.message : String(error),
      opportunityId,
    });
  }
}

async function handlePipelineStageChanged(event: EventPayload) {
  const { analysisId, fromStage, toStage, userId } = event.payload as {
    analysisId: string;
    fromStage: string;
    toStage: string;
    userId: string;
  };

  if (fromStage === toStage) return;

  handlersLog.info("Pipeline stage changed", { analysisId, fromStage, toStage, userId });

  try {
    const analysis = await prisma.analysis.findUnique({
      where: { id: analysisId },
      select: { caseName: true },
    });

    const stageLabels: Record<string, string> = {
      NOVA_OPORTUNIDADE: "Nova oportunidade",
      EM_ANALISE: "Em análise",
      APROVADA: "Aprovada",
      REJEITADA: "Rejeitada",
      PROPOSTA_ENVIADA: "Proposta enviada",
      RESULTADO_LICITACAO: "Resultado da licitação",
      EM_ENTREGA: "Em entrega",
      CONTRATADA: "Contratada",
      HOMOLOGADA: "Homologada",
      FINALIZADA: "Finalizada",
      PERDIDA: "Perdida",
    };

    const fromLabel = stageLabels[fromStage] ?? fromStage;
    const toLabel = stageLabels[toStage] ?? toStage;

    await prisma.userNotification.create({
      data: {
        userId,
        type: "SYSTEM",
        title: "Etapa do pipeline alterada",
        message: `"${analysis?.caseName ?? analysisId}": ${fromLabel} → ${toLabel}.`,
        linkUrl: `/opportunities/${analysisId}`,
        metadata: { eventAnalysisId: analysisId, fromStage, toStage },
      },
    });
  } catch (error) {
    handlersLog.error("Failed to create notification for pipeline.stage.changed", {
      error: error instanceof Error ? error.message : String(error),
      analysisId,
    });
  }
}

async function handleDocumentExpiring(event: EventPayload) {
  const { documentId, category, daysUntilExpiry, userId } = event.payload as {
    documentId: string;
    category: string;
    daysUntilExpiry: number;
    userId: string;
  };

  handlersLog.warn("Document expiring", { documentId, category, daysUntilExpiry, userId });
}

async function handleKitGenerated(event: EventPayload) {
  const { kitId, opportunityId, userId } = event.payload as {
    kitId: string;
    opportunityId: string;
    userId: string;
  };

  handlersLog.info("Kit generated", { kitId, opportunityId, userId });

  try {
    await prisma.userNotification.create({
      data: {
        userId,
        type: "SYSTEM",
        title: "Kit de documentos gerado",
        message: "Seu kit de habilitação está pronto para download.",
        linkUrl: `/opportunities/${opportunityId}`,
        metadata: { eventKitId: kitId, eventOpportunityId: opportunityId },
      },
    });
  } catch (error) {
    handlersLog.error("Failed to create notification for kit.generated", {
      error: error instanceof Error ? error.message : String(error),
      kitId,
    });
  }
}

async function handlePaymentReceived(event: EventPayload) {
  const { paymentId, contractId, userId, amountCents } = event.payload as {
    paymentId: string;
    contractId: string;
    userId: string;
    amountCents?: number;
  };

  handlersLog.info("Payment received", { paymentId, contractId, userId, amountCents });

  try {
    await prisma.userNotification.create({
      data: {
        userId,
        type: "SYSTEM",
        title: "Pagamento registrado",
        message: `Pagamento de ${amountCents ? `R$ ${(amountCents / 100).toFixed(2)}` : "parcela"} registrado no contrato.`,
        linkUrl: `/opportunities/${contractId}`,
        metadata: { eventPaymentId: paymentId, eventContractId: contractId },
      },
    });
  } catch (error) {
    handlersLog.error("Failed to create notification for payment.received", {
      error: error instanceof Error ? error.message : String(error),
      paymentId,
    });
  }
}

async function handleProposalGenerated(event: EventPayload) {
  const { analysisId, userId } = event.payload as {
    analysisId: string;
    userId: string;
  };

  handlersLog.info("Proposal generated", { analysisId, userId });

  try {
    await prisma.userNotification.create({
      data: {
        userId,
        type: "ANALYSIS_CREATED",
        title: "Rascunho de proposta criado",
        message: "Um rascunho de proposta foi gerado automaticamente. Revise antes de enviar.",
        linkUrl: `/opportunities/${analysisId}/proposal`,
        metadata: { eventAnalysisId: analysisId },
      },
    });
  } catch (error) {
    handlersLog.error("Failed to create notification for proposal.generated", {
      error: error instanceof Error ? error.message : String(error),
      analysisId,
    });
  }
}

async function handleFeedbackSubmitted(event: EventPayload) {
  const { analysisId, participated, result, userId } = event.payload as {
    analysisId: string;
    participated: boolean;
    result: string;
    userId: string;
  };

  handlersLog.info("Feedback submitted", { analysisId, participated, result, userId });

  if (analysisId) {
    try {
      const { calculateScore } = await import("@/server/services/scoring");
      await calculateScore(analysisId, userId);
      handlersLog.info("Score recomputed after feedback", { analysisId });
    } catch (error) {
      handlersLog.error("Failed to recompute score after feedback", {
        error: error instanceof Error ? error.message : String(error),
        analysisId,
      });
    }
  }
}
