import { prisma } from "@/server/infra/database/db";
import { Prisma } from "@prisma/client";

export interface CreatePostWinCaseInput {
  userId: string;
  opportunityId: string;
  caseName?: string;
  agencyName?: string;
  agencyCnpj?: string;
  wonValueCents?: number;
  wonAt?: Date;
  proposalId?: string;
}

export interface PostWinCaseWithRelations {
  id: string;
  userId: string;
  opportunityId: string;
  caseName: string;
  status: string;
  wonValueCents: number | null;
  wonAt: Date | null;
  agencyName: string | null;
  agencyCnpj: string | null;
  createdAt: Date;
  instruments: Array<{
    id: string;
    type: string;
    number: string;
    valueCents: number | null;
    status: string;
  }>;
  executionItems: Array<{
    id: string;
    description: string;
    awardedQuantity: Prisma.Decimal | null;
    deliveredQuantity: Prisma.Decimal | null;
    status: string;
  }>;
  supplyOrders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    items: Array<{
      id: string;
      description: string;
      requestedQuantity: Prisma.Decimal;
    }>;
  }>;
}

export class PostWinCaseService {
  /**
   * Get PostWinCase with full relations
   */
  async getPostWinCase(
    userId: string,
    postWinCaseId: string
  ): Promise<PostWinCaseWithRelations | null> {
    const result = await prisma.postWinCase.findFirst({
      where: {
        id: postWinCaseId,
        userId: userId, // Tenant isolation
      },
      include: {
        instruments: {
          select: {
            id: true,
            type: true,
            number: true,
            valueCents: true,
            status: true,
          },
          orderBy: { createdAt: "asc" },
        },
        executionItems: {
          select: {
            id: true,
            description: true,
            awardedQuantity: true,
            deliveredQuantity: true,
            status: true,
          },
          orderBy: { itemNumber: "asc" },
        },
        supplyOrders: {
          include: {
            items: {
              select: {
                id: true,
                description: true,
                requestedQuantity: true,
              },
              orderBy: { createdAt: "asc" },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    return result as PostWinCaseWithRelations | null;
  }

  /**
   * Get all PostWinCases for a user
   */
  async listPostWinCases(
    userId: string,
    options?: {
      status?: string;
      limit?: number;
      offset?: number;
    }
  ) {
    const where: Prisma.PostWinCaseWhereInput = {
      userId: userId,
    };

    if (options?.status) {
      where.status = options.status as any;
    }

    const [items, total] = await Promise.all([
      prisma.postWinCase.findMany({
        where,
        include: {
          _count: {
            select: {
              instruments: true,
              executionItems: true,
              supplyOrders: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: options?.limit ?? 20,
        skip: options?.offset ?? 0,
      }),
      prisma.postWinCase.count({ where }),
    ]);

    return { items, total };
  }

  /**
   * Create PostWinCase - IDEMPOTENT
   * Only creates if one doesn't already exist for this opportunity
   */
  async createPostWinCase(input: CreatePostWinCaseInput): Promise<{
    created: boolean;
    postWinCase: PostWinCaseWithRelations;
  }> {
    // Check for existing case (idempotency)
    const existing = await prisma.postWinCase.findUnique({
      where: {
        userId_opportunityId: {
          userId: input.userId,
          opportunityId: input.opportunityId,
        },
      },
    });

    if (existing) {
      const full = await this.getPostWinCase(input.userId, existing.id);
      return { created: false, postWinCase: full! };
    }

    // Get opportunity details for snapshot
    const analysis = await prisma.analysis.findFirst({
      where: {
        id: input.opportunityId,
        userId: input.userId,
      },
      select: {
        caseName: true,
        agency: true,
        pncpControlNumber: true,
      },
    });

    // Generate case name if not provided
    const caseName =
      input.caseName ||
      `Caso ${analysis?.caseName || input.opportunityId.slice(0, 8)} - ${new Date().toLocaleDateString("pt-BR")}`;

    // Create new case
    const created = await prisma.postWinCase.create({
      data: {
        userId: input.userId,
        opportunityId: input.opportunityId,
        opportunityNum: analysis?.pncpControlNumber || null,
        caseName,
        status: "DRAFT",
        agencyName: input.agencyName || analysis?.agency || null,
        agencyCnpj: input.agencyCnpj || null,
        wonValueCents: input.wonValueCents,
        wonAt: input.wonAt,
        proposalId: input.proposalId,
      },
    });

    const full = await this.getPostWinCase(input.userId, created.id);
    return { created: true, postWinCase: full! };
  }

  /**
   * Update PostWinCase
   */
  async updatePostWinCase(
    userId: string,
    postWinCaseId: string,
    data: {
      caseName?: string;
      status?: string;
    }
  ) {
    // Verify ownership
    const existing = await prisma.postWinCase.findFirst({
      where: { id: postWinCaseId, userId },
    });

    if (!existing) {
      return null;
    }

    return prisma.postWinCase.update({
      where: { id: postWinCaseId },
      data: {
        ...(data.caseName && { caseName: data.caseName }),
        ...(data.status && { status: data.status as any }),
      },
    });
  }

  /**
   * Add ExecutionItem to PostWinCase
   */
  async addExecutionItem(
    userId: string,
    postWinCaseId: string,
    item: {
      opportunityItemId?: string;
      proposalItemId?: string;
      itemNumber?: string;
      description: string;
      unit?: string;
      awardedQuantity?: number;
      awardedUnitPrice?: number;
      awardedTaxRate?: number;
    }
  ) {
    // Verify ownership
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: postWinCaseId, userId },
    });

    if (!postWinCase) {
      throw new Error("PostWinCase not found or access denied");
    }

    return prisma.executionItem.create({
      data: {
        postWinCaseId,
        opportunityItemId: item.opportunityItemId,
        proposalItemId: item.proposalItemId,
        itemNumber: item.itemNumber,
        description: item.description,
        unit: item.unit,
        awardedQuantity: item.awardedQuantity
          ? new Prisma.Decimal(item.awardedQuantity)
          : null,
        awardedUnitPrice: item.awardedUnitPrice
          ? new Prisma.Decimal(item.awardedUnitPrice)
          : null,
        awardedTaxRate: item.awardedTaxRate
          ? new Prisma.Decimal(item.awardedTaxRate)
          : null,
        status: "PENDING",
      },
    });
  }

  /**
   * Add Instrument to PostWinCase
   */
  async addInstrument(
    userId: string,
    postWinCaseId: string,
    instrument: {
      type: string;
      number: string;
      description?: string;
      issueDate: Date;
      effectiveDate?: Date;
      expirationDate?: Date;
      valueCents?: number;
      counterpartyName?: string;
      counterpartyDocument?: string;
      metadata?: object;
    }
  ) {
    // Verify ownership
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: postWinCaseId, userId },
    });

    if (!postWinCase) {
      throw new Error("PostWinCase not found or access denied");
    }

    return prisma.instrument.create({
      data: {
        postWinCaseId,
        type: instrument.type as any,
        number: instrument.number,
        description: instrument.description,
        issueDate: instrument.issueDate,
        effectiveDate: instrument.effectiveDate,
        expirationDate: instrument.expirationDate,
        valueCents: instrument.valueCents,
        status: "DRAFT",
        counterpartyName: instrument.counterpartyName,
        counterpartyDocument: instrument.counterpartyDocument,
        metadata: instrument.metadata ? JSON.parse(JSON.stringify(instrument.metadata)) : null,
      },
    });
  }

  /**
   * Create SupplyOrder for PostWinCase
   */
  async createSupplyOrder(
    userId: string,
    postWinCaseId: string,
    data: {
      orderNumber: string;
      orderDate?: Date;
      expectedDelivery?: Date;
      notes?: string;
    }
  ) {
    // Verify ownership
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: postWinCaseId, userId },
    });

    if (!postWinCase) {
      throw new Error("PostWinCase not found or access denied");
    }

    return prisma.supplyOrder.create({
      data: {
        postWinCaseId,
        orderNumber: data.orderNumber,
        orderDate: data.orderDate,
        expectedDelivery: data.expectedDelivery,
        notes: data.notes,
        status: "DRAFT",
      },
    });
  }

  /**
   * Add SupplyOrderItem
   */
  async addSupplyOrderItem(
    userId: string,
    supplyOrderId: string,
    item: {
      executionItemId?: string;
      description: string;
      unit?: string;
      requestedQuantity: number;
      targetUnitPrice?: number;
    }
  ) {
    // Verify ownership via SupplyOrder -> PostWinCase -> User
    const supplyOrder = await prisma.supplyOrder.findFirst({
      where: {
        id: supplyOrderId,
        postWinCase: { userId },
      },
    });

    if (!supplyOrder) {
      throw new Error("SupplyOrder not found or access denied");
    }

    return prisma.supplyOrderItem.create({
      data: {
        supplyOrderId,
        executionItemId: item.executionItemId,
        description: item.description,
        unit: item.unit,
        requestedQuantity: new Prisma.Decimal(item.requestedQuantity),
        targetUnitPrice: item.targetUnitPrice
          ? new Prisma.Decimal(item.targetUnitPrice)
          : null,
        status: "PENDING",
      },
    });
  }

  /**
   * Get execution summary for a PostWinCase
   */
  async getExecutionSummary(userId: string, postWinCaseId: string) {
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: postWinCaseId, userId },
      include: {
        executionItems: true,
        supplyOrders: {
          include: {
            items: true,
          },
        },
      },
    });

    if (!postWinCase) {
      return null;
    }

    // Calculate totals
    let totalAwarded = 0;
    let totalDelivered = 0;
    let totalInvoiced = 0;

    for (const item of postWinCase.executionItems) {
      if (item.awardedQuantity) {
        totalAwarded += Number(item.awardedQuantity);
      }
      if (item.deliveredQuantity) {
        totalDelivered += Number(item.deliveredQuantity);
      }
      if (item.invoicedQuantity) {
        totalInvoiced += Number(item.invoicedQuantity);
      }
    }

    // Count supply orders
    const supplyOrderCount = postWinCase.supplyOrders.length;
    const supplyOrderItemCount = postWinCase.supplyOrders.reduce(
      (sum, so) => sum + so.items.length,
      0
    );

    return {
      postWinCaseId,
      caseName: postWinCase.caseName,
      status: postWinCase.status,
      executionItems: {
        total: postWinCase.executionItems.length,
        awardedQuantity: totalAwarded,
        deliveredQuantity: totalDelivered,
        invoicedQuantity: totalInvoiced,
        fulfillmentRate:
          totalAwarded > 0 ? (totalDelivered / totalAwarded) * 100 : 0,
      },
      supplyOrders: {
        count: supplyOrderCount,
        itemsCount: supplyOrderItemCount,
      },
    };
  }
}

// Singleton instance
export const postWinCaseService = new PostWinCaseService();
