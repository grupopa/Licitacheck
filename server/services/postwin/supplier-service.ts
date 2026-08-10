import { prisma } from "@/server/infra/database/db";
import { z } from "zod";
import { Decimal } from "@prisma/client/runtime/library";

// ─── Zod Schemas ───────────────────────────────────────────────────────────────

export const CreateSupplierSchema = z.object({
  legalName: z.string().min(1).max(255),
  tradeName: z.string().max(255).optional(),
  documentType: z.enum(["CNPJ", "CPF"]).optional(),
  documentNumber: z.string().max(20).optional(),
  contactName: z.string().max(255).optional(),
  email: z.string().email().max(255).optional(),
  phone: z.string().max(20).optional(),
  website: z.string().url().max(500).optional(),
  address: z.string().max(500).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(2).optional(),
  postalCode: z.string().max(10).optional(),
  notes: z.string().max(1000).optional(),
  typicalLeadTimeDays: z.number().int().positive().optional(),
});

export const UpdateSupplierSchema = CreateSupplierSchema.partial();

export type CreateSupplierInput = z.infer<typeof CreateSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof UpdateSupplierSchema>;

// ─── Normalize CNPJ/CPF ────────────────────────────────────────────────────────

function normalizeDocument(doc: string): string {
  return doc.replace(/\D/g, "");
}

// ─── Service ───────────────────────────────────────────────────────────────────

export class SupplierService {
  /**
   * Create a new supplier with tenant isolation and CNPJ dedup
   */
  async create(userId: string, data: CreateSupplierInput) {
    const documentNumber = data.documentNumber
      ? normalizeDocument(data.documentNumber)
      : undefined;

    // Check for duplicate CNPJ within tenant
    if (documentNumber) {
      const existing = await prisma.supplier.findFirst({
        where: { userId, documentNumber },
      });
      if (existing) {
        throw new Error("FORNECEDOR_DUPLICADO");
      }
    }

    return prisma.supplier.create({
      data: {
        ...data,
        documentNumber,
        userId,
      },
    });
  }

  /**
   * Get supplier by ID with tenant isolation
   */
  async getById(userId: string, supplierId: string) {
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, userId },
    });

    if (!supplier) {
      throw new Error("FORNECEDOR_NAO_ENCONTRADO");
    }

    return supplier;
  }

  /**
   * List suppliers for tenant with optional search
   */
  async list(
    userId: string,
    options?: {
      search?: string;
      isActive?: boolean;
      page?: number;
      pageSize?: number;
    }
  ) {
    const { search, isActive, page = 1, pageSize = 20 } = options ?? {};

    const where: Record<string, unknown> = { userId };

    if (isActive !== undefined) {
      where.isActive = isActive;
    }

    if (search) {
      where.OR = [
        { legalName: { contains: search, mode: "insensitive" } },
        { tradeName: { contains: search, mode: "insensitive" } },
        { documentNumber: { contains: search } },
      ];
    }

    const [suppliers, total] = await Promise.all([
      prisma.supplier.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { legalName: "asc" },
      }),
      prisma.supplier.count({ where }),
    ]);

    return {
      data: suppliers,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  /**
   * Update supplier with tenant isolation
   */
  async update(userId: string, supplierId: string, data: UpdateSupplierInput) {
    // Verify ownership
    await this.getById(userId, supplierId);

    const documentNumber = data.documentNumber
      ? normalizeDocument(data.documentNumber)
      : undefined;

    // Check for duplicate CNPJ if changing
    if (documentNumber) {
      const existing = await prisma.supplier.findFirst({
        where: { userId, documentNumber, id: { not: supplierId } },
      });
      if (existing) {
        throw new Error("FORNECEDOR_DUPLICADO");
      }
    }

    return prisma.supplier.update({
      where: { id: supplierId },
      data: { ...data, documentNumber },
    });
  }

  /**
   * Soft delete (deactivate) supplier with tenant isolation
   */
  async deactivate(userId: string, supplierId: string) {
    await this.getById(userId, supplierId);

    return prisma.supplier.update({
      where: { id: supplierId },
      data: { isActive: false },
    });
  }

  /**
   * Record price history for future intelligence
   */
  async recordPriceHistory(
    supplierId: string,
    data: {
      description: string;
      brand?: string;
      model?: string;
      quantity?: Decimal;
      unitCostCents: number;
      totalCostCents: number;
      freightCents?: number;
      currency?: string;
      purchaseOrderId?: string;
      postWinCaseId?: string;
      orderedAt?: Date;
      expectedAt?: Date;
      receivedAt?: Date;
    }
  ) {
    return prisma.supplierPriceHistory.create({
      data: { supplierId, ...data },
    });
  }

  /**
   * Get price history for supplier
   */
  async getPriceHistory(
    userId: string,
    supplierId: string,
    options?: { description?: string; limit?: number }
  ) {
    // Verify ownership
    await this.getById(userId, supplierId);

    const { description, limit = 50 } = options ?? {};

    return prisma.supplierPriceHistory.findMany({
      where: {
        supplierId,
        ...(description ? { description: { contains: description, mode: "insensitive" } } : {}),
      },
      take: limit,
      orderBy: { createdAt: "desc" },
    });
  }
}

export const supplierService = new SupplierService();
