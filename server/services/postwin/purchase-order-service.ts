import { prisma } from "@/server/infra/database/db";
import { z } from "zod";
import { Decimal } from "@prisma/client/runtime/library";

// ─── Zod Schemas ───────────────────────────────────────────────────────────────

export const CreatePurchaseOrderItemSchema = z.object({
  supplyOrderItemId: z.string().optional(),
  executionItemId: z.string().optional(),
  description: z.string().min(1).max(500),
  brand: z.string().max(200).optional(),
  model: z.string().max(200).optional(),
  unit: z.string().max(20).optional(),
  quantity: z.number().positive(),
  unitCostCents: z.number().int().nonnegative(),
});

export const CreatePurchaseOrderSchema = z.object({
  postWinCaseId: z.string().optional(),
  supplyOrderId: z.string().optional(),
  supplierId: z.string().min(1),
  orderNumber: z.string().min(1).max(100),
  externalRef: z.string().max(100).optional(),
  orderedAt: z.string().datetime().optional(),
  expectedAt: z.string().datetime().optional(),
  currency: z.string().max(3).default("BRL"),
  freightCents: z.number().int().nonnegative().default(0),
  otherCostsCents: z.number().int().nonnegative().default(0),
  notes: z.string().max(2000).optional(),
  items: z.array(CreatePurchaseOrderItemSchema).min(1),
});

export const UpdatePurchaseOrderSchema = z.object({
  supplierId: z.string().optional(),
  externalRef: z.string().max(100).optional(),
  orderedAt: z.string().datetime().optional(),
  expectedAt: z.string().datetime().optional(),
  freightCents: z.number().int().nonnegative().optional(),
  otherCostsCents: z.number().int().nonnegative().optional(),
  notes: z.string().max(2000).optional(),
  status: z.enum(["DRAFT", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"]).optional(),
});

export type CreatePurchaseOrderInput = z.infer<typeof CreatePurchaseOrderSchema>;
export type UpdatePurchaseOrderInput = z.infer<typeof UpdatePurchaseOrderSchema>;

// ─── Service ───────────────────────────────────────────────────────────────────

export class PurchaseOrderService {
  /**
   * Create purchase order with atomic transaction
   * Calculates totals from items
   */
  async create(userId: string, data: CreatePurchaseOrderInput) {
    // Verify supplier ownership
    const supplier = await prisma.supplier.findFirst({
      where: { id: data.supplierId, userId },
    });
    if (!supplier) {
      throw new Error("FORNECEDOR_NAO_ENCONTRADO");
    }

    // Verify PostWinCase ownership if provided
    if (data.postWinCaseId) {
      const postWinCase = await prisma.postWinCase.findFirst({
        where: { id: data.postWinCaseId, userId },
      });
      if (!postWinCase) {
        throw new Error("POST_WIN_CASE_NAO_ENCONTRADO");
      }
    }

    return prisma.$transaction(async (tx) => {
      // Calculate totals
      let subtotalCents = 0;
      const itemsData = data.items.map((item) => {
        const totalCostCents = item.quantity * item.unitCostCents;
        subtotalCents += totalCostCents;
        return {
          ...item,
          quantity: new Decimal(item.quantity),
          receivedQuantity: new Decimal(0),
          pendingQuantity: new Decimal(item.quantity),
          totalCostCents,
          status: "PENDING" as const,
        };
      });

      const totalCents = subtotalCents + data.freightCents + data.otherCostsCents;

      // Create purchase order with items
      const purchaseOrder = await tx.purchaseOrder.create({
        data: {
          userId,
          postWinCaseId: data.postWinCaseId,
          supplyOrderId: data.supplyOrderId,
          supplierId: data.supplierId,
          orderNumber: data.orderNumber,
          externalRef: data.externalRef,
          status: "DRAFT",
          orderedAt: data.orderedAt ? new Date(data.orderedAt) : null,
          expectedAt: data.expectedAt ? new Date(data.expectedAt) : null,
          currency: data.currency,
          subtotalCents,
          freightCents: data.freightCents,
          otherCostsCents: data.otherCostsCents,
          totalCents,
          notes: data.notes,
          items: {
            create: itemsData,
          },
        },
        include: {
          supplier: true,
          items: true,
        },
      });

      return purchaseOrder;
    });
  }

  /**
   * Get purchase order by ID with tenant isolation
   */
  async getById(userId: string, purchaseOrderId: string) {
    const purchaseOrder = await prisma.purchaseOrder.findFirst({
      where: { id: purchaseOrderId, userId },
      include: {
        supplier: true,
        items: {
          include: {
            supplyOrderItem: true,
            executionItem: true,
            receiptItems: true,
          },
        },
        inboundReceipts: true,
      },
    });

    if (!purchaseOrder) {
      throw new Error("PURCHASE_ORDER_NAO_ENCONTRADO");
    }

    return purchaseOrder;
  }

  /**
   * List purchase orders with tenant isolation
   */
  async list(
    userId: string,
    options?: {
      supplierId?: string;
      postWinCaseId?: string;
      status?: string;
      page?: number;
      pageSize?: number;
    }
  ) {
    const { supplierId, postWinCaseId, status, page = 1, pageSize = 20 } = options ?? {};

    const where: Record<string, unknown> = { userId };

    if (supplierId) where.supplierId = supplierId;
    if (postWinCaseId) where.postWinCaseId = postWinCaseId;
    if (status) where.status = status;

    const [purchaseOrders, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: { select: { id: true, legalName: true, tradeName: true } },
          items: { select: { id: true, quantity: true, receivedQuantity: true, status: true } },
        },
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { createdAt: "desc" },
      }),
      prisma.purchaseOrder.count({ where }),
    ]);

    return {
      data: purchaseOrders,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  /**
   * Update purchase order with recalculation
   */
  async update(
    userId: string,
    purchaseOrderId: string,
    data: UpdatePurchaseOrderInput
  ) {
    // Verify ownership
    const existing = await this.getById(userId, purchaseOrderId);

    // Cannot update if already RECEIVED or CANCELLED
    if (["RECEIVED", "CANCELLED"].includes(existing.status)) {
      throw new Error("PURCHASE_ORDER_IMUTAVEL");
    }

    return prisma.$transaction(async (tx) => {
      const updateData: Record<string, unknown> = { ...data };

      if (data.orderedAt) updateData.orderedAt = new Date(data.orderedAt);
      if (data.expectedAt) updateData.expectedAt = new Date(data.expectedAt);

      // Recalculate totals if costs changed
      if (data.freightCents !== undefined || data.otherCostsCents !== undefined) {
        const freight = data.freightCents ?? existing.freightCents;
        const other = data.otherCostsCents ?? existing.otherCostsCents;
        updateData.totalCents = existing.subtotalCents + freight + other;
      }

      // Update status transitions
      if (data.status === "ORDERED" && existing.status === "DRAFT") {
        updateData.orderedAt = updateData.orderedAt ?? new Date();
      }

      return tx.purchaseOrder.update({
        where: { id: purchaseOrderId },
        data: updateData,
        include: {
          supplier: true,
          items: true,
        },
      });
    });
  }

  /**
   * Cancel purchase order
   */
  async cancel(userId: string, purchaseOrderId: string) {
    const existing = await this.getById(userId, purchaseOrderId);

    if (existing.status === "CANCELLED") {
      throw new Error("JA_CANCELADO");
    }

    if (existing.status === "RECEIVED") {
      throw new Error("CANCELAMENTO_NAO_PERMITIDO");
    }

    return prisma.purchaseOrder.update({
      where: { id: purchaseOrderId },
      data: { status: "CANCELLED" },
    });
  }

  /**
   * Get execution summary for a PostWinCase
   * Shows: awarded, purchased, received, pending
   */
  async getExecutionSummary(userId: string, postWinCaseId: string) {
    // Verify ownership
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: postWinCaseId, userId },
    });
    if (!postWinCase) {
      throw new Error("POST_WIN_CASE_NAO_ENCONTRADO");
    }

    // Get execution items
    const executionItems = await prisma.executionItem.findMany({
      where: { postWinCaseId },
      include: {
        supplyOrderItems: {
          include: {
            supplyOrder: {
              include: {
                purchaseOrders: {
                  include: {
                    items: {
                      include: {
                        receiptItems: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        purchaseOrderItems: {
          include: {
            purchaseOrder: {
              include: {
                items: {
                  include: {
                    receiptItems: true,
                  },
                },
              },
            },
            receiptItems: true,
          },
        },
      },
    });

    // Calculate summaries per execution item
    const summary = executionItems.map((item) => {
      const awardedQty = Number(item.awardedQuantity ?? 0);

      // Sum from purchase orders (via supply order)
      let purchasedQty = 0;
      let receivedQty = 0;

      for (const supplyOrderItem of item.supplyOrderItems) {
        for (const po of supplyOrderItem.supplyOrder.purchaseOrders) {
          const poItem = po.items.find((i) => i.executionItemId === item.id);
          if (poItem) {
            purchasedQty += Number(poItem.quantity);
            for (const receipt of poItem.receiptItems) {
              receivedQty += Number(receipt.acceptedQuantity);
            }
          }
        }
      }

      // Also check direct purchase order items
      for (const poi of item.purchaseOrderItems) {
        purchasedQty += Number(poi.quantity);
        for (const receipt of poi.receiptItems) {
          receivedQty += Number(receipt.acceptedQuantity);
        }
      }

      return {
        id: item.id,
        description: item.description,
        unit: item.unit,
        awardedQuantity: awardedQty,
        purchasedQuantity: purchasedQty,
        receivedQuantity: receivedQty,
        pendingPurchase: awardedQty - purchasedQty,
        pendingReceipt: purchasedQty - receivedQty,
      };
    });

    return {
      postWinCaseId,
      caseName: postWinCase.caseName,
      items: summary,
      totals: {
        awarded: summary.reduce((sum, i) => sum + i.awardedQuantity, 0),
        purchased: summary.reduce((sum, i) => sum + i.purchasedQuantity, 0),
        received: summary.reduce((sum, i) => sum + i.receivedQuantity, 0),
      },
    };
  }
}

export const purchaseOrderService = new PurchaseOrderService();
