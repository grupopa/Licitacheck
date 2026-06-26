import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";

export async function listEmpenhos(input: {
  userId: string;
  contractId: string;
}) {
  return prisma.empenho.findMany({
    where: { contractId: input.contractId, userId: input.userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function createEmpenho(input: {
  userId: string;
  contractId: string;
  empenhoNumber?: string;
  empenhoDate?: string;
  valueCents: number;
  description?: string;
}) {
  const contract = await prisma.contract.findFirst({
    where: { id: input.contractId, userId: input.userId },
  });
  if (!contract) {
    throw new AppError({ message: "Contrato não encontrado.", code: "NOT_FOUND", statusCode: 404 });
  }

  return prisma.empenho.create({
    data: {
      contractId: input.contractId,
      userId: input.userId,
      empenhoNumber: input.empenhoNumber,
      empenhoDate: input.empenhoDate ? new Date(input.empenhoDate) : null,
      valueCents: input.valueCents,
      description: input.description,
    },
  });
}

export async function listDeliveries(input: {
  userId: string;
  contractId: string;
}) {
  return prisma.contractDelivery.findMany({
    where: { contractId: input.contractId, userId: input.userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function createDelivery(input: {
  userId: string;
  contractId: string;
  description: string;
  deliveryDate?: string;
  quantity?: number;
  unit?: string;
  progressPercent?: number;
}) {
  const contract = await prisma.contract.findFirst({
    where: { id: input.contractId, userId: input.userId },
  });
  if (!contract) {
    throw new AppError({ message: "Contrato não encontrado.", code: "NOT_FOUND", statusCode: 404 });
  }

  const delivery = await prisma.contractDelivery.create({
    data: {
      contractId: input.contractId,
      userId: input.userId,
      description: input.description,
      deliveryDate: input.deliveryDate ? new Date(input.deliveryDate) : null,
      quantity: input.quantity,
      unit: input.unit,
      progressPercent: input.progressPercent ?? 0,
    },
  });

  if (input.progressPercent !== undefined) {
    await prisma.contract.update({
      where: { id: input.contractId },
      data: { currentDeliveryProgress: input.progressPercent },
    });
  }

  return delivery;
}

export async function listPaymentSchedule(input: {
  userId: string;
  contractId: string;
}) {
  return prisma.paymentSchedule.findMany({
    where: { contractId: input.contractId, userId: input.userId },
    orderBy: { installmentNumber: "asc" },
  });
}

export async function createPaymentSchedule(input: {
  userId: string;
  contractId: string;
  installmentNumber: number;
  dueDate: string;
  valueCents: number;
}) {
  const contract = await prisma.contract.findFirst({
    where: { id: input.contractId, userId: input.userId },
  });
  if (!contract) {
    throw new AppError({ message: "Contrato não encontrado.", code: "NOT_FOUND", statusCode: 404 });
  }

  return prisma.paymentSchedule.create({
    data: {
      contractId: input.contractId,
      userId: input.userId,
      installmentNumber: input.installmentNumber,
      dueDate: new Date(input.dueDate),
      valueCents: input.valueCents,
    },
  });
}

export async function markPaymentReceived(input: {
  userId: string;
  paymentId: string;
  paidValueCents?: number;
}) {
  const payment = await prisma.paymentSchedule.findFirst({
    where: { id: input.paymentId, userId: input.userId },
  });
  if (!payment) {
    throw new AppError({ message: "Parcela não encontrada.", code: "NOT_FOUND", statusCode: 404 });
  }

  return prisma.paymentSchedule.update({
    where: { id: input.paymentId },
    data: {
      status: "RECEBIDO",
      paidAt: new Date(),
      paidValueCents: input.paidValueCents ?? payment.valueCents,
    },
  });
}
