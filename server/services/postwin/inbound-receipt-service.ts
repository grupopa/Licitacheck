import { prisma } from "@/server/infra/database/db";
import { z } from "zod";
import { Decimal } from "@prisma/client/runtime/library";

// ─── Zod Schemas ───────────────────────────────────────────────────────────────

export const CreateInboundReceiptItemSchema = z.object({
  purchaseOrderItemId: z.string().min(1),
  quantity: z.number().positive(),
  acceptedQuantity: z.number().nonnegative().default(0),
  rejectedQuantity: z.number().nonnegative().default(0),
  notes: z.string().max(500).optional(),
});

export const CreateInboundReceiptSchema = z.object({
  purchaseOrderId: z.string().min(1),
  receiptNumber: z.string().min(1).max(100),
  supplierInvoice: z.string().max(100).optional(),
  receivedAt: z.string().datetime(),
  notes: z.string().max(2000).optional(),
  occurrenceNotes: z.string().max(2000).optional(),
  items: z.array(CreateInboundReceiptItemSchema).min(1),
});

export type CreateInboundReceiptInput = z.infer<typeof CreateInboundReceiptSchema>;

// ─── Service ───────────────────────────────────────────────────────────────────

export class InboundReceiptService {
  /**
   * Create inbound receipt with atomic transaction
   * Handles partial receipts and updates purchase order status
   */
  async create(userId: string, data: CreateInboundReceiptInput) {
    // Verify purchase order ownership
    const purchaseOrder = await prisma.purchaseOrder.findFirst({
      where: { id: data.purchaseOrderId, userId },
      include: { items: true },
    });

    if (!purchaseOrder) {
      throw new Error("PURCHASE_ORDER_NAO_ENCONTRADO");
    }

    if (purchaseOrder.status === "CANCELLED") {
      throw new Error("PURCHASE_ORDER_CANCELADO");
    }

    return prisma.$transaction(async (tx) => {
      // Validate quantities and update received quantities
      let allFullyReceived = true;

      for (const receiptItem of data.items) {
        const poItem = purchaseOrder.items.find(
          (item) => item.id === receiptItem.purchaseOrderItemId
        );

        if (!poItem) {
          throw new Error(`ITEM_NAO_ENCONTRADO:${receiptItem.purchaseOrderItemId}`);
        }

        const currentReceived = Number(poItem.receivedQuantity);
        const newReceiptQty = receiptItem.quantity;
        const totalAfterReceipt = currentReceived + newReceiptQty;
        const originalQty = Number(poItem.quantity);

        // Prevent over-receipt (with small tolerance for floating point)
        if (totalAfterReceipt > originalQty + 0.0001) {
          throw new Error("QUANTIDADE_EXCEDE_COMPRADO");
        }

        if (totalAfterReceipt < originalQty - 0.0001) {
          allFullyReceived = false;
        }
      }

      // Create receipt with items
      const receipt = await tx.inboundReceipt.create({
        data: {
          userId,
          purchaseOrderId: data.purchaseOrderId,
          receiptNumber: data.receiptNumber,
          supplierInvoice: data.supplierInvoice,
          status: "CONFIRMED",
          receivedAt: new Date(data.receivedAt),
          notes: data.notes,
          occurrenceNotes: data.occurrenceNotes,
          items: {
            create: data.items.map((item) => ({
              purchaseOrderItemId: item.purchaseOrderItemId,
              quantity: new Decimal(item.quantity),
              acceptedQuantity: new Decimal(item.acceptedQuantity ?? item.quantity),
              rejectedQuantity: new Decimal(item.rejectedQuantity ?? 0),
              notes: item.notes,
            })),
          },
        },
        include: {
          items: true,
        },
      });

      // Update received quantities on purchase order items
      for (const receiptItem of data.items) {
        const poItem = purchaseOrder.items.find(
          (item) => item.id === receiptItem.purchaseOrderItemId
        );

        if (poItem) {
          const newReceived = Number(poItem.receivedQuantity) + receiptItem.quantity;
          const originalQty = Number(poItem.quantity);
          const newPending = Math.max(0, originalQty - newReceived);

          await tx.purchaseOrderItem.update({
            where: { id: poItem.id },
            data: {
              receivedQuantity: new Decimal(newReceived),
              pendingQuantity: new Decimal(newPending),
              status: newPending > 0.0001 ? "PARTIALLY_RECEIVED" : "RECEIVED",
            },
          });
        }
      }

      // Update purchase order status
      let newPOStatus: "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED" = "ORDERED";

      if (allFullyReceived) {
        newPOStatus = "RECEIVED";
      } else {
        // Check if ANY item has been received
        const updatedItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: data.purchaseOrderId },
        });

        const hasPartial = updatedItems.some(
          (item) => Number(item.receivedQuantity) > 0
        );

        if (hasPartial) {
          newPOStatus = "PARTIALLY_RECEIVED";
        }
      }

      await tx.purchaseOrder.update({
        where: { id: data.purchaseOrderId },
        data: { status: newPOStatus },
      });

      // Update execution item INBOUND received quantities
      for (const receiptItem of data.items) {
        const poItem = purchaseOrder.items.find(
          (item) => item.id === receiptItem.purchaseOrderItemId
        );

        if (poItem?.executionItemId) {
          const execItem = await tx.executionItem.findUnique({
            where: { id: poItem.executionItemId },
          });

          if (execItem) {
            // Use inboundReceivedQuantity (not deliveredQuantity - that's for OUTBOUND)
            const currentInbound = Number(execItem.inboundReceivedQuantity ?? 0);
            const newInbound = currentInbound + receiptItem.quantity;

            await tx.executionItem.update({
              where: { id: poItem.executionItemId },
              data: {
                inboundReceivedQuantity: new Decimal(newInbound),
                status: newInbound >= Number(execItem.awardedQuantity ?? 0)
                  ? "FULFILLED"
                  : newInbound > 0
                  ? "IN_PROGRESS"
                  : "PENDING",
              },
            });
          }
        }
      }

      return receipt;
    });
  }

  /**
   * Get receipt by ID with tenant isolation
   */
  async getById(userId: string, receiptId: string) {
    const receipt = await prisma.inboundReceipt.findFirst({
      where: { id: receiptId, userId },
      include: {
        items: {
          include: {
            purchaseOrderItem: {
              include: {
                purchaseOrder: {
                  include: { supplier: true },
                },
              },
            },
          },
        },
      },
    });

    if (!receipt) {
      throw new Error("RECEIPT_NAO_ENCONTRADO");
    }

    return receipt;
  }

  /**
   * List receipts for purchase order
   */
  async listByPurchaseOrder(
    userId: string,
    purchaseOrderId: string,
    options?: { page?: number; pageSize?: number }
  ) {
    // Verify purchase order ownership
    const po = await prisma.purchaseOrder.findFirst({
      where: { id: purchaseOrderId, userId },
    });

    if (!po) {
      throw new Error("PURCHASE_ORDER_NAO_ENCONTRADO");
    }

    const { page = 1, pageSize = 20 } = options ?? {};

    const [receipts, total] = await Promise.all([
      prisma.inboundReceipt.findMany({
        where: { purchaseOrderId },
        include: {
          items: {
            select: {
              id: true,
              quantity: true,
              acceptedQuantity: true,
              rejectedQuantity: true,
            },
          },
        },
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: { receivedAt: "desc" },
      }),
      prisma.inboundReceipt.count({ where: { purchaseOrderId } }),
    ]);

    return {
      data: receipts,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }

  /**
   * Void (cancel) a receipt
   * Reverses the received quantities
   */
  async void(userId: string, receiptId: string) {
    const receipt = await this.getById(userId, receiptId);

    if (receipt.status === "VOID") {
      throw new Error("JA_VOIDADO");
    }

    return prisma.$transaction(async (tx) => {
      // Reverse received quantities
      for (const item of receipt.items) {
        const poItem = await tx.purchaseOrderItem.findUnique({
          where: { id: item.purchaseOrderItemId },
        });

        if (poItem) {
          const newReceived = Number(poItem.receivedQuantity) - Number(item.quantity);
          const originalQty = Number(poItem.quantity);
          const newPending = Math.max(0, originalQty - newReceived);

          await tx.purchaseOrderItem.update({
            where: { id: poItem.id },
            data: {
              receivedQuantity: new Decimal(Math.max(0, newReceived)),
              pendingQuantity: new Decimal(newPending),
              status: newPending >= originalQty - 0.0001 ? "PENDING" : "PARTIALLY_RECEIVED",
            },
          });
        }

        // Also reverse execution item delivered quantity
        const fullPoItem = await tx.purchaseOrderItem.findUnique({
          where: { id: item.purchaseOrderItemId },
          include: { purchaseOrder: true },
        });

        if (fullPoItem?.executionItemId) {
          const execItem = await tx.executionItem.findUnique({
            where: { id: fullPoItem.executionItemId },
          });

          if (execItem) {
            const newDelivered = Math.max(
              0,
              Number(execItem.deliveredQuantity ?? 0) - Number(item.quantity)
            );

            await tx.executionItem.update({
              where: { id: fullPoItem.executionItemId },
              data: {
                deliveredQuantity: new Decimal(newDelivered),
                status: newDelivered >= Number(execItem.awardedQuantity ?? 0)
                  ? "FULFILLED"
                  : newDelivered > 0
                  ? "IN_PROGRESS"
                  : "PENDING",
              },
            });
          }
        }
      }

      // Mark receipt as void
      return tx.inboundReceipt.update({
        where: { id: receiptId },
        data: { status: "VOID" },
      });
    });
  }
}

export const inboundReceiptService = new InboundReceiptService();
