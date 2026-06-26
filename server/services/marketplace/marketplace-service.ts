import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";

const marketplaceLogger = logger.child({ scope: "marketplace" });

// ---------------------------------------------------------------------------
// Supplier CRUD
// ---------------------------------------------------------------------------

export type CreateSupplierInput = {
  workspaceId: string;
  name: string;
  cnpj?: string;
  description?: string;
  website?: string;
  logoUrl?: string;
  categories?: string[];
};

export async function createSupplier(input: CreateSupplierInput) {
  return prisma.marketplaceSupplier.create({
    data: {
      workspaceId: input.workspaceId,
      name: input.name,
      cnpj: input.cnpj,
      description: input.description,
      website: input.website,
      logoUrl: input.logoUrl,
      categories: input.categories ?? [],
    },
  });
}

export async function listSuppliers(workspaceId: string) {
  return prisma.marketplaceSupplier.findMany({
    where: { workspaceId, isActive: true },
    include: { _count: { select: { catalogItems: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function getSupplier(id: string) {
  return prisma.marketplaceSupplier.findUnique({
    where: { id },
    include: { catalogItems: true },
  });
}

// ---------------------------------------------------------------------------
// Catalog CRUD
// ---------------------------------------------------------------------------

export type CreateCatalogItemInput = {
  supplierId: string;
  name: string;
  description?: string;
  catmatCode?: string;
  unitOfMeasure?: string;
  unitPriceCents?: number;
  minQuantity?: number;
  leadTimeDays?: number;
  availableStock?: string;
};

export async function addCatalogItem(input: CreateCatalogItemInput) {
  return prisma.marketplaceCatalogItem.create({
    data: {
      supplierId: input.supplierId,
      name: input.name,
      description: input.description,
      catmatCode: input.catmatCode,
      unitOfMeasure: input.unitOfMeasure ?? "UN",
      unitPriceCents: input.unitPriceCents,
      minQuantity: input.minQuantity ?? 1,
      leadTimeDays: input.leadTimeDays,
      availableStock: input.availableStock,
    },
  });
}

export async function searchCatalog(query: string, categories?: string[]) {
  return prisma.marketplaceCatalogItem.findMany({
    where: {
      isActive: true,
      ...(categories?.length
        ? { supplier: { categories: { hasSome: categories } } }
        : {}),
      OR: [
        { name: { contains: query, mode: "insensitive" } },
        { description: { contains: query, mode: "insensitive" } },
        { catmatCode: { contains: query, mode: "insensitive" } },
      ],
    },
    include: {
      supplier: { select: { id: true, name: true, rating: true } },
    },
    take: 50,
  });
}

// ---------------------------------------------------------------------------
// Quote Requests
// ---------------------------------------------------------------------------

export type CreateQuoteRequestInput = {
  opportunityId: string;
  requesterUserId: string;
  supplierId: string;
  message?: string;
  deadline?: Date;
};

export async function createQuoteRequest(input: CreateQuoteRequestInput) {
  const request = await prisma.supplierQuoteRequest.create({
    data: {
      opportunityId: input.opportunityId,
      requesterUserId: input.requesterUserId,
      supplierId: input.supplierId,
      message: input.message,
      deadline: input.deadline,
    },
    include: { supplier: true },
  });

  marketplaceLogger.info("Quote request created", {
    id: request.id,
    supplierId: input.supplierId,
    opportunityId: input.opportunityId,
  });

  return request;
}

export async function listQuoteRequests(workspaceId: string) {
  return prisma.supplierQuoteRequest.findMany({
    where: {
      opportunity: { userId: workspaceId },
    },
    include: {
      supplier: { select: { id: true, name: true } },
      response: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function respondToQuoteRequest(
  quoteRequestId: string,
  supplierId: string,
  totalValueCents: number,
  notes?: string,
  validUntil?: Date
) {
  const response = await prisma.supplierQuoteResponse.create({
    data: {
      quoteRequestId,
      supplierId,
      totalValueCents,
      notes,
      validUntil,
    },
  });

  await prisma.supplierQuoteRequest.update({
    where: { id: quoteRequestId },
    data: { status: "RESPONDED" },
  });

  await prisma.marketplaceSupplier.update({
    where: { id: supplierId },
    data: { totalQuotes: { increment: 1 } },
  });

  return response;
}

export async function acceptQuote(quoteRequestId: string) {
  return prisma.supplierQuoteRequest.update({
    where: { id: quoteRequestId },
    data: { status: "ACCEPTED" },
  });
}

export async function rejectQuote(quoteRequestId: string) {
  return prisma.supplierQuoteRequest.update({
    where: { id: quoteRequestId },
    data: { status: "REJECTED" },
  });
}
