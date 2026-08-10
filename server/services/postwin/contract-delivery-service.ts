import { z } from "zod";
import { Decimal } from "decimal.js";
import { prisma } from "@/server/infra/database/db";
import { requireCurrentUserForApi } from "@/server/auth/session";

// ─── Schemas ───────────────────────────────────────────────────────────────────

export const DeliveryModeSchema = z.enum([
  "INTERNAL_FULFILLMENT",
  "DIRECT_SUPPLIER",
  "SERVICE",
  "DIGITAL",
]);
export type DeliveryMode = z.infer<typeof DeliveryModeSchema>;

export const DeliveryStatusSchema = z.enum([
  "DRAFT",
  "READY",
  "IN_TRANSIT",
  "DELIVERED",
  "ACCEPTED",
  "PARTIALLY_ACCEPTED",
  "CANCELLED",
]);
export type DeliveryStatus = z.infer<typeof DeliveryStatusSchema>;

export const AcceptanceStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "PARTIALLY_ACCEPTED",
  "REJECTED",
]);
export type AcceptanceStatus = z.infer<typeof AcceptanceStatusSchema>;

export const CreateDeliveryItemSchema = z.object({
  supplyOrderItemId: z.string().optional(),
  executionItemId: z.string().optional(),
  description: z.string().min(1).max(500),
  brand: z.string().max(100).optional(),
  model: z.string().max(100).optional(),
  unit: z.string().max(30).optional(),
  deliveredQuantity: z.number().positive(),
  unitValueCents: z.number().int().nonnegative().optional(),
});
export type CreateDeliveryItemInput = z.infer<typeof CreateDeliveryItemSchema>;

export const CreateDeliverySchema = z.object({
  postWinCaseId: z.string().min(1),
  supplyOrderId: z.string().optional(),
  deliveryNumber: z.string().min(1).max(50),
  mode: DeliveryModeSchema.default("INTERNAL_FULFILLMENT"),
  carrier: z.string().max(200).optional(),
  trackingCode: z.string().max(100).optional(),
  shippingNotes: z.string().max(1000).optional(),
  deliveryAddress: z.string().max(500).optional(),
  deliveryCity: z.string().max(100).optional(),
  deliveryState: z.string().max(50).optional(),
  deliveryZipCode: z.string().max(20).optional(),
  deliveryContact: z.string().max(200).optional(),
  plannedAt: z.string().datetime().optional(),
  expectedAt: z.string().datetime().optional(),
  outboundFreightCents: z.number().int().nonnegative().optional(),
  notes: z.string().max(2000).optional(),
  items: z.array(CreateDeliveryItemSchema).min(1),
});
export type CreateDeliveryInput = z.infer<typeof CreateDeliverySchema>;

export const UpdateDeliveryStatusSchema = z.object({
  status: DeliveryStatusSchema,
  shippedAt: z.string().datetime().optional(),
  deliveredAt: z.string().datetime().optional(),
  notes: z.string().max(2000).optional(),
});
export type UpdateDeliveryStatusInput = z.infer<typeof UpdateDeliveryStatusSchema>;

export const CreateAcceptanceSchema = z.object({
  contractDeliveryId: z.string().min(1),
  deliveryItemId: z.string().optional(),
  acceptedQuantity: z.number().nonnegative().optional(),
  rejectedQuantity: z.number().nonnegative().optional(),
  acceptedBy: z.string().max(200).optional(),
  acceptedAt: z.string().datetime().optional(),
  protocolNumber: z.string().max(100).optional(),
  documentUrl: z.string().url().optional(),
  notes: z.string().max(2000).optional(),
  rejectionReason: z.string().max(1000).optional(),
});
export type CreateAcceptanceInput = z.infer<typeof CreateAcceptanceSchema>;

export const DeliveryBalanceSchema = z.object({
  supplyOrderItemId: z.string(),
  requestedQuantity: z.number(),
  deliveredQuantity: z.number(),
  acceptedQuantity: z.number(),
  pendingDelivery: z.number(),
  pendingAcceptance: z.number(),
});
export type DeliveryBalance = z.infer<typeof DeliveryBalanceSchema>;

// ─── Errors ───────────────────────────────────────────────────────────────────

class DeliveryError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 400
  ) {
    super(message);
    this.name = "DeliveryError";
  }
}

// ─── Service ──────────────────────────────────────────────────────────────────

export class ContractDeliveryService {
  /**
   * Create a new delivery with items atomically
   */
  async create(userId: string, data: CreateDeliveryInput) {
    // Validate PostWinCase ownership
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: data.postWinCaseId, userId },
    });
    if (!postWinCase) {
      throw new DeliveryError("Caso não encontrado", "CASO_NAO_ENCONTRADO", 404);
    }

    // Validate supplyOrder belongs to same postWinCase if provided
    if (data.supplyOrderId) {
      const supplyOrder = await prisma.supplyOrder.findFirst({
        where: { id: data.supplyOrderId, postWinCaseId: data.postWinCaseId },
      });
      if (!supplyOrder) {
        throw new DeliveryError(
          "Ordem de fornecimento não pertence a este caso",
          "SUPPLY_ORDER_INVALIDA",
          400
        );
      }
    }

    // Validate items ownership
    for (const item of data.items) {
      if (item.executionItemId) {
        const execItem = await prisma.executionItem.findFirst({
          where: { id: item.executionItemId, postWinCaseId: data.postWinCaseId },
        });
        if (!execItem) {
          throw new DeliveryError(
            `Item de execução ${item.executionItemId} não pertence a este caso`,
            "EXECUTION_ITEM_INVALIDO",
            400
          );
        }
      }
      if (item.supplyOrderItemId) {
        const soItem = await prisma.supplyOrderItem.findFirst({
          where: {
            id: item.supplyOrderItemId,
            supplyOrder: { postWinCaseId: data.postWinCaseId },
          },
        });
        if (!soItem) {
          throw new DeliveryError(
            `Item de ordem ${item.supplyOrderItemId} não pertence a este caso`,
            "SUPPLY_ORDER_ITEM_INVALIDO",
            400
          );
        }
      }
    }

    // Check for duplicate delivery number
    const existing = await prisma.contractDelivery.findUnique({
      where: { userId_deliveryNumber: { userId, deliveryNumber: data.deliveryNumber } },
    });
    if (existing) {
      throw new DeliveryError(
        "Número de entrega já existe",
        "DELIVERY_DUPLICADA",
        409
      );
    }

    return prisma.$transaction(async (tx) => {
      // Create delivery
      const delivery = await tx.contractDelivery.create({
        data: {
          userId,
          postWinCaseId: data.postWinCaseId,
          supplyOrderId: data.supplyOrderId,
          deliveryNumber: data.deliveryNumber,
          mode: data.mode,
          carrier: data.carrier,
          trackingCode: data.trackingCode,
          shippingNotes: data.shippingNotes,
          deliveryAddress: data.deliveryAddress,
          deliveryCity: data.deliveryCity,
          deliveryState: data.deliveryState,
          deliveryZipCode: data.deliveryZipCode,
          deliveryContact: data.deliveryContact,
          plannedAt: data.plannedAt ? new Date(data.plannedAt) : null,
          expectedAt: data.expectedAt ? new Date(data.expectedAt) : null,
          outboundFreightCents: data.outboundFreightCents,
          notes: data.notes,
          status: "DRAFT",
        },
      });

      // Create items
      for (const item of data.items) {
        await tx.deliveryItem.create({
          data: {
            contractDeliveryId: delivery.id,
            supplyOrderItemId: item.supplyOrderItemId,
            executionItemId: item.executionItemId,
            description: item.description,
            brand: item.brand,
            model: item.model,
            unit: item.unit,
            deliveredQuantity: new Decimal(item.deliveredQuantity),
            unitValueCents: item.unitValueCents,
          },
        });
      }

      return this.getById(userId, delivery.id);
    });
  }

  /**
   * Get delivery by ID with full items
   */
  async getById(userId: string, deliveryId: string) {
    const delivery = await prisma.contractDelivery.findFirst({
      where: { id: deliveryId, userId },
      include: {
        items: true,
        acceptances: true,
        supplyOrder: true,
        postWinCase: true,
      },
    });
    if (!delivery) {
      throw new DeliveryError("Entrega não encontrada", "DELIVERY_NAO_ENCONTRADA", 404);
    }
    return delivery;
  }

  /**
   * List deliveries with filters
   */
  async list(userId: string, options?: {
    postWinCaseId?: string;
    supplyOrderId?: string;
    status?: DeliveryStatus;
    limit?: number;
    offset?: number;
  }) {
    const where: any = { userId };
    if (options?.postWinCaseId) where.postWinCaseId = options.postWinCaseId;
    if (options?.supplyOrderId) where.supplyOrderId = options.supplyOrderId;
    if (options?.status) where.status = options.status;

    const [deliveries, total] = await Promise.all([
      prisma.contractDelivery.findMany({
        where,
        include: {
          items: true,
          _count: { select: { acceptances: true } },
        },
        orderBy: { createdAt: "desc" },
        take: options?.limit ?? 50,
        skip: options?.offset ?? 0,
      }),
      prisma.contractDelivery.count({ where }),
    ]);

    return { deliveries, total };
  }

  /**
   * Update delivery status
   */
  async updateStatus(
    userId: string,
    deliveryId: string,
    data: UpdateDeliveryStatusInput
  ) {
    const delivery = await prisma.contractDelivery.findFirst({
      where: { id: deliveryId, userId },
    });
    if (!delivery) {
      throw new DeliveryError("Entrega não encontrada", "DELIVERY_NAO_ENCONTRADA", 404);
    }

    // Cancellation rules
    if (data.status === "CANCELLED") {
      if (!["DRAFT", "READY", "IN_TRANSIT"].includes(delivery.status)) {
        throw new DeliveryError(
          "Não é possível cancelar entrega já entregue ou aceita",
          "CANCELAMENTO_NAO_PERMITIDO",
          400
        );
      }
    }

    // Update executionItem.deliveredQuantity when delivery moves to DELIVERED/IN_TRANSIT
    if (["IN_TRANSIT", "DELIVERED"].includes(data.status)) {
      await this.allocateDeliveryToExecutionItems(delivery.id, data.status === "DELIVERED");
    }

    return prisma.contractDelivery.update({
      where: { id: deliveryId },
      data: {
        status: data.status,
        shippedAt: data.shippedAt ? new Date(data.shippedAt) : delivery.shippedAt,
        deliveredAt: data.deliveredAt ? new Date(data.deliveredAt) : delivery.deliveredAt,
        notes: data.notes ?? delivery.notes,
      },
      include: { items: true },
    });
  }

  /**
   * Allocate delivery quantities to execution items (OUTBOUND)
   */
  private async allocateDeliveryToExecutionItems(deliveryId: string, markDelivered: boolean) {
    const delivery = await prisma.contractDelivery.findUnique({
      where: { id: deliveryId },
      include: { items: true },
    });
    if (!delivery) return;

    for (const item of delivery.items) {
      if (!item.executionItemId) continue;

      const execItem = await prisma.executionItem.findUnique({
        where: { id: item.executionItemId },
      });
      if (!execItem) continue;

      const currentDelivered = Number(execItem.deliveredQuantity ?? 0);
      const additionalDelivered = Number(item.deliveredQuantity);
      const newDelivered = currentDelivered + additionalDelivered;

      // Update status based on awarded quantity
      const awardedQty = Number(execItem.awardedQuantity ?? 0);
      let newStatus: "PENDING" | "IN_PROGRESS" | "FULFILLED" | "PARTIAL" | "CANCELLED" = "IN_PROGRESS";
      if (awardedQty > 0 && newDelivered >= awardedQty) {
        newStatus = "FULFILLED";
      } else if (newDelivered > 0) {
        newStatus = "IN_PROGRESS";
      } else {
        newStatus = "PENDING";
      }

      await prisma.executionItem.update({
        where: { id: item.executionItemId },
        data: {
          deliveredQuantity: new Decimal(newDelivered),
          status: newStatus,
        },
      });
    }
  }

  /**
   * Get delivery balance for a supply order
   */
  async getDeliveryBalance(userId: string, supplyOrderId: string): Promise<DeliveryBalance[]> {
    const supplyOrder = await prisma.supplyOrder.findFirst({
      where: { id: supplyOrderId, postWinCase: { userId } },
      include: {
        items: {
          include: {
            deliveryItems: {
              include: {
                contractDelivery: true,
                acceptances: true,
              },
            },
          },
        },
      },
    });
    if (!supplyOrder) {
      throw new DeliveryError("Ordem não encontrada", "SUPPLY_ORDER_NAO_ENCONTRADA", 404);
    }

    return supplyOrder.items.map((item) => {
      const requestedQty = Number(item.requestedQuantity);
      const deliveredQty = item.deliveryItems.reduce(
        (sum, di) => sum + Number(di.deliveredQuantity),
        0
      );
      const acceptedQty = item.deliveryItems.reduce(
        (sum, di) => sum + di.acceptances.reduce(
          (aSum, acc) => aSum + Number(acc.acceptedQuantity ?? 0),
          0
        ),
        0
      );

      return {
        supplyOrderItemId: item.id,
        requestedQuantity: requestedQty,
        deliveredQuantity: deliveredQty,
        acceptedQuantity: acceptedQty,
        pendingDelivery: Math.max(0, requestedQty - deliveredQty),
        pendingAcceptance: Math.max(0, deliveredQty - acceptedQty),
      };
    });
  }

  /**
   * Get execution summary with all balances
   */
  async getExecutionSummary(userId: string, postWinCaseId: string) {
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: postWinCaseId, userId },
      include: {
        executionItems: {
          include: {
            supplyOrderItems: {
              include: {
                purchaseOrderItems: {
                  include: {
                    receiptItems: {
                      include: { inboundReceipt: true },
                    },
                  },
                },
                deliveryItems: {
                  include: {
                    contractDelivery: true,
                    acceptances: true,
                  },
                },
              },
            },
          },
        },
        supplyOrders: {
          include: {
            items: {
              include: {
                deliveryItems: { include: { acceptances: true } },
              },
            },
          },
        },
      },
    });
    if (!postWinCase) {
      throw new DeliveryError("Caso não encontrado", "CASO_NAO_ENCONTRADO", 404);
    }

    return {
      postWinCaseId: postWinCase.id,
      opportunityId: postWinCase.opportunityId,
      wonValueCents: postWinCase.wonValueCents,
      items: postWinCase.executionItems.map((item) => {
        const awardedQty = Number(item.awardedQuantity ?? 0);
        const purchasedQty = item.supplyOrderItems.reduce(
          (sum, soi) => sum + soi.purchaseOrderItems.reduce(
            (pSum, poi) => pSum + Number(poi.quantity),
            0
          ),
          0
        );
        const receivedQty = item.supplyOrderItems.reduce(
          (sum, soi) => sum + soi.purchaseOrderItems.reduce(
            (pSum, poi) => pSum + poi.receiptItems.reduce(
              (rSum, ri) => rSum + Number(ri.quantity),
              0
            ),
            0
          ),
          0
        );
        const deliveredQty = Number(item.deliveredQuantity ?? 0);
        const acceptedQty = item.supplyOrderItems.reduce(
          (sum, soi) => sum + soi.deliveryItems.reduce(
            (dSum, di) => dSum + di.acceptances.reduce(
              (aSum, acc) => aSum + Number(acc.acceptedQuantity ?? 0),
              0
            ),
            0
          ),
          0
        );

        return {
          id: item.id,
          description: item.description,
          unit: item.unit,
          awardedQuantity: awardedQty,
          purchasedQuantity: purchasedQty,
          receivedQuantity: receivedQty,
          deliveredQuantity: deliveredQty,
          acceptedQuantity: acceptedQty,
          pendingDelivery: Math.max(0, awardedQty - deliveredQty),
          pendingAcceptance: Math.max(0, deliveredQty - acceptedQty),
          status: item.status,
        };
      }),
      supplyOrders: postWinCase.supplyOrders.map((so) => ({
        id: so.id,
        orderNumber: so.orderNumber,
        status: so.status,
        items: so.items.map((item) => {
          const requestedQty = Number(item.requestedQuantity);
          const deliveredQty = item.deliveryItems.reduce(
            (sum, di) => sum + Number(di.deliveredQuantity),
            0
          );
          const acceptedQty = item.deliveryItems.reduce(
            (sum, di) => sum + di.acceptances.reduce(
              (aSum, acc) => aSum + Number(acc.acceptedQuantity ?? 0),
              0
            ),
            0
          );
          return {
            id: item.id,
            description: item.description,
            requestedQuantity: requestedQty,
            deliveredQuantity: deliveredQty,
            acceptedQuantity: acceptedQty,
            pendingDelivery: Math.max(0, requestedQty - deliveredQty),
            pendingAcceptance: Math.max(0, deliveredQty - acceptedQty),
          };
        }),
      })),
    };
  }

  /**
   * Delete delivery (only DRAFT allowed)
   */
  async delete(userId: string, deliveryId: string) {
    const delivery = await prisma.contractDelivery.findFirst({
      where: { id: deliveryId, userId },
    });
    if (!delivery) {
      throw new DeliveryError("Entrega não encontrada", "DELIVERY_NAO_ENCONTRADA", 404);
    }
    if (delivery.status !== "DRAFT") {
      throw new DeliveryError(
        "Apenas entregas em rascunho podem ser excluídas",
        "EXCLUSAO_NAO_PERMITIDA",
        400
      );
    }

    await prisma.contractDelivery.delete({ where: { id: deliveryId } });
    return { deleted: true };
  }
}

export class AcceptanceService {
  /**
   * Register acceptance for a delivery
   */
  async create(userId: string, data: CreateAcceptanceInput) {
    // Validate delivery ownership
    const delivery = await prisma.contractDelivery.findFirst({
      where: { id: data.contractDeliveryId, userId },
      include: { items: true },
    });
    if (!delivery) {
      throw new DeliveryError("Entrega não encontrada", "DELIVERY_NAO_ENCONTRADA", 404);
    }
    if (!["DELIVERED", "IN_TRANSIT", "READY"].includes(delivery.status)) {
      throw new DeliveryError(
        "Entrega deve estar entregue ou pronta para aceite",
        "ACEITE_NAO_PERMITIDO",
        400
      );
    }

    // Validate delivery item if provided
    if (data.deliveryItemId) {
      const itemExists = delivery.items.some((i) => i.id === data.deliveryItemId);
      if (!itemExists) {
        throw new DeliveryError(
          "Item de entrega não encontrado nesta entrega",
          "ITEM_INVALIDO",
          400
        );
      }

      // Get delivery item to validate quantities
      const deliveryItem = delivery.items.find((i) => i.id === data.deliveryItemId)!;
      const acceptedQty = data.acceptedQuantity ?? Number(deliveryItem.deliveredQuantity);
      const rejectedQty = data.rejectedQuantity ?? 0;
      const totalQty = Number(deliveryItem.deliveredQuantity);

      if (acceptedQty + rejectedQty > totalQty) {
        throw new DeliveryError(
          "Quantidade aceita + rejeitada não pode exceder quantidade entregue",
          "QUANTIDADE_EXCEDIDA",
          400
        );
      }

      // Check for over-acceptance from concurrent requests
      const existingAcceptances = await prisma.acceptance.findMany({
        where: { deliveryItemId: data.deliveryItemId },
      });
      const alreadyAccepted = existingAcceptances.reduce(
        (sum, acc) => sum + Number(acc.acceptedQuantity ?? 0),
        0
      );
      if (acceptedQty > totalQty - alreadyAccepted) {
        throw new DeliveryError(
          "Quantidade aceite excede saldo disponível (concorrência)",
          "OVER_ACCEPTANCE",
          409
        );
      }
    }

    // Determine status
    let status: AcceptanceStatus = "ACCEPTED";
    if (data.rejectedQuantity && Number(data.rejectedQuantity) > 0) {
      status = "PARTIALLY_ACCEPTED";
    }
    if (data.acceptedQuantity === 0 && Number(data.rejectedQuantity) > 0) {
      status = "REJECTED";
    }

    return prisma.$transaction(async (tx) => {
      const acceptance = await tx.acceptance.create({
        data: {
          contractDeliveryId: data.contractDeliveryId,
          deliveryItemId: data.deliveryItemId,
          status,
          acceptedQuantity: data.acceptedQuantity !== undefined
            ? new Decimal(data.acceptedQuantity)
            : null,
          rejectedQuantity: data.rejectedQuantity !== undefined
            ? new Decimal(data.rejectedQuantity)
            : null,
          acceptedBy: data.acceptedBy,
          acceptedAt: data.acceptedAt ? new Date(data.acceptedAt) : new Date(),
          protocolNumber: data.protocolNumber,
          documentUrl: data.documentUrl,
          notes: data.notes,
          rejectionReason: data.rejectionReason,
        },
      });

      // Update delivery status based on acceptances
      await this.updateDeliveryStatus(tx, data.contractDeliveryId);

      return acceptance;
    });
  }

  /**
   * Update delivery status based on acceptances
   */
  private async updateDeliveryStatus(tx: any, deliveryId: string) {
    const delivery = await tx.contractDelivery.findUnique({
      where: { id: deliveryId },
      include: {
        items: {
          include: { acceptances: true },
        },
      },
    });
    if (!delivery) return;

    let hasAccepted = false;
    let hasRejected = false;
    let totalItems = delivery.items.length;
    let processedItems = 0;

    for (const item of delivery.items) {
      const accepted = item.acceptances.reduce(
        (sum, acc) => sum + Number(acc.acceptedQuantity ?? 0),
        0
      );
      const rejected = item.acceptances.reduce(
        (sum, acc) => sum + Number(acc.rejectedQuantity ?? 0),
        0
      );
      const delivered = Number(item.deliveredQuantity);

      if (accepted > 0) hasAccepted = true;
      if (rejected > 0 || accepted + rejected < delivered) hasRejected = true;
      if (accepted + rejected >= delivered) processedItems++;
    }

    let newStatus: DeliveryStatus = delivery.status;
    if (processedItems === totalItems && totalItems > 0) {
      newStatus = hasRejected ? "PARTIALLY_ACCEPTED" : "ACCEPTED";
    }

    if (newStatus !== delivery.status) {
      await tx.contractDelivery.update({
        where: { id: deliveryId },
        data: { status: newStatus },
      });
    }
  }

  /**
   * Get acceptance by ID
   */
  async getById(userId: string, acceptanceId: string) {
    const acceptance = await prisma.acceptance.findFirst({
      where: { id: acceptanceId },
      include: {
        contractDelivery: {
          include: { postWinCase: true },
        },
        deliveryItem: true,
      },
    });
    if (!acceptance || acceptance.contractDelivery.postWinCase.userId !== userId) {
      throw new DeliveryError("Aceite não encontrado", "ACEITE_NAO_ENCONTRADO", 404);
    }
    return acceptance;
  }
}

// ─── Singleton instances ───────────────────────────────────────────────────────

export const contractDeliveryService = new ContractDeliveryService();
export const acceptanceService = new AcceptanceService();
