import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";

export async function listInvoices(input: {
  userId: string;
  contractId: string;
}) {
  return prisma.contractInvoice.findMany({
    where: { contractId: input.contractId, userId: input.userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function createInvoice(input: {
  userId: string;
  contractId: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  valueCents: number;
  description?: string;
  nfseNumber?: string;
  nfeNumber?: string;
}) {
  const contract = await prisma.contract.findFirst({
    where: { id: input.contractId, userId: input.userId },
  });
  if (!contract) {
    throw new AppError({ message: "Contrato não encontrado.", code: "NOT_FOUND", statusCode: 404 });
  }

  return prisma.contractInvoice.create({
    data: {
      contractId: input.contractId,
      userId: input.userId,
      invoiceNumber: input.invoiceNumber,
      invoiceDate: input.invoiceDate ? new Date(input.invoiceDate) : null,
      valueCents: input.valueCents,
      description: input.description,
      nfseNumber: input.nfseNumber,
      nfeNumber: input.nfeNumber,
    },
  });
}

export async function markInvoiceIssued(input: {
  userId: string;
  invoiceId: string;
  nfseNumber?: string;
  nfeNumber?: string;
}) {
  const invoice = await prisma.contractInvoice.findFirst({
    where: { id: input.invoiceId, userId: input.userId },
  });
  if (!invoice) {
    throw new AppError({ message: "Nota fiscal não encontrada.", code: "NOT_FOUND", statusCode: 404 });
  }

  return prisma.contractInvoice.update({
    where: { id: input.invoiceId },
    data: {
      status: "EMITIDA",
      issuedAt: new Date(),
      nfseNumber: input.nfseNumber ?? invoice.nfseNumber,
      nfeNumber: input.nfeNumber ?? invoice.nfeNumber,
    },
  });
}

export async function markInvoicePaid(input: {
  userId: string;
  invoiceId: string;
}) {
  const invoice = await prisma.contractInvoice.findFirst({
    where: { id: input.invoiceId, userId: input.userId },
  });
  if (!invoice) {
    throw new AppError({ message: "Nota fiscal não encontrada.", code: "NOT_FOUND", statusCode: 404 });
  }

  return prisma.contractInvoice.update({
    where: { id: input.invoiceId },
    data: {
      status: "PAGA",
      paidAt: new Date(),
    },
  });
}
