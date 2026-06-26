import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import type { ContractStatus } from "@prisma/client";

export async function getOrCreateContract(input: {
  userId: string;
  opportunityId: string;
}) {
  const existing = await prisma.contract.findUnique({
    where: { opportunityId: input.opportunityId },
  });

  if (existing) return existing;

  const analysis = await prisma.analysis.findFirst({
    where: { id: input.opportunityId, userId: input.userId },
    select: { id: true, caseName: true },
  });

  if (!analysis) {
    throw new AppError({
      message: "Oportunidade não encontrada.",
      code: "NOT_FOUND",
      statusCode: 404,
    });
  }

  return prisma.contract.create({
    data: {
      opportunityId: input.opportunityId,
      userId: input.userId,
    },
  });
}

export async function updateContract(input: {
  userId: string;
  opportunityId: string;
  data: {
    contractNumber?: string | null;
    signingDate?: string | null;
    startDate?: string | null;
    endDate?: string | null;
    contractValueCents?: number | null;
    paymentMethod?: string | null;
    paymentTerms?: string | null;
    installments?: number | null;
    hasRetention?: boolean;
    retentionPercent?: number | null;
    status?: ContractStatus;
    currentDeliveryProgress?: number;
    notes?: string | null;
  };
}) {
  const contract = await prisma.contract.findUnique({
    where: { opportunityId: input.opportunityId },
  });

  if (!contract || contract.userId !== input.userId) {
    throw new AppError({
      message: "Contrato não encontrado.",
      code: "NOT_FOUND",
      statusCode: 404,
    });
  }

  const updateData: Record<string, unknown> = {};
  if (input.data.contractNumber !== undefined) updateData.contractNumber = input.data.contractNumber;
  if (input.data.signingDate !== undefined) updateData.signingDate = input.data.signingDate ? new Date(input.data.signingDate) : null;
  if (input.data.startDate !== undefined) updateData.startDate = input.data.startDate ? new Date(input.data.startDate) : null;
  if (input.data.endDate !== undefined) updateData.endDate = input.data.endDate ? new Date(input.data.endDate) : null;
  if (input.data.contractValueCents !== undefined) updateData.contractValueCents = input.data.contractValueCents;
  if (input.data.paymentMethod !== undefined) updateData.paymentMethod = input.data.paymentMethod;
  if (input.data.paymentTerms !== undefined) updateData.paymentTerms = input.data.paymentTerms;
  if (input.data.installments !== undefined) updateData.installments = input.data.installments;
  if (input.data.hasRetention !== undefined) updateData.hasRetention = input.data.hasRetention;
  if (input.data.retentionPercent !== undefined) updateData.retentionPercent = input.data.retentionPercent;
  if (input.data.status !== undefined) updateData.status = input.data.status;
  if (input.data.currentDeliveryProgress !== undefined) updateData.currentDeliveryProgress = input.data.currentDeliveryProgress;
  if (input.data.notes !== undefined) updateData.notes = input.data.notes;

  return prisma.contract.update({
    where: { id: contract.id },
    data: updateData,
  });
}

export async function getContractSummary(input: {
  userId: string;
  opportunityId: string;
}) {
  const contract = await prisma.contract.findUnique({
    where: { opportunityId: input.opportunityId },
  });

  if (!contract || contract.userId !== input.userId) {
    return null;
  }

  return contract;
}
