import { z } from "zod";
import { Decimal } from "decimal.js";
import { prisma } from "@/server/infra/database/db";

// ─── Schemas ───────────────────────────────────────────────────────────────────

export const InvoiceStatusSchema = z.enum(["DRAFT", "ISSUED", "CANCELLED", "VOIDED"]);
export type InvoiceStatus = z.infer<typeof InvoiceStatusSchema>;

export const ReceivableStatusSchema = z.enum(["OPEN", "PARTIALLY_PAID", "PAID", "OVERDUE", "CANCELLED"]);
export type ReceivableStatus = z.infer<typeof ReceivableStatusSchema>;

export const PaymentStatusSchema = z.enum(["PENDING", "RECEIVED", "REVERSED"]);
export type PaymentStatus = z.infer<typeof PaymentStatusSchema>;

export const OperationalCostCategorySchema = z.enum([
  "FREIGHT_OUTBOUND",
  "INSURANCE",
  "INSTALLATION",
  "TRAVEL",
  "ART",
  "COMMISSION",
  "STORAGE",
  "FINANCIAL_COST",
  "TAX",
  "FEE",
  "OTHER",
]);
export type OperationalCostCategory = z.infer<typeof OperationalCostCategorySchema>;

export const CreateInvoiceItemSchema = z.object({
  executionItemId: z.string().optional(),
  deliveryItemId: z.string().optional(),
  acceptanceId: z.string().optional(),
  supplyOrderItemId: z.string().optional(),
  description: z.string().min(1).max(500),
  brand: z.string().max(100).optional(),
  model: z.string().max(100).optional(),
  unit: z.string().max(30).optional(),
  quantity: z.number().positive(),
  unitPriceCents: z.number().int().nonnegative(),
});
export type CreateInvoiceItemInput = z.infer<typeof CreateInvoiceItemSchema>;

export const CreateInvoiceSchema = z.object({
  postWinCaseId: z.string().min(1),
  invoiceNumber: z.string().min(1).max(50),
  series: z.string().max(20).optional(),
  issuedAt: z.string().datetime(),
  dueDate: z.string().datetime().optional(),
  subtotalCents: z.number().int().nonnegative().optional(),
  taxCents: z.number().int().nonnegative().optional(),
  discountCents: z.number().int().nonnegative().optional(),
  externalReference: z.string().max(200).optional(),
  documentUrl: z.string().url().optional(),
  notes: z.string().max(2000).optional(),
  items: z.array(CreateInvoiceItemSchema).min(1),
});
export type CreateInvoiceInput = z.infer<typeof CreateInvoiceSchema>;

export const UpdateInvoiceSchema = z.object({
  invoiceNumber: z.string().min(1).max(50).optional(),
  series: z.string().max(20).optional(),
  issuedAt: z.string().datetime().optional(),
  dueDate: z.string().datetime().optional(),
  subtotalCents: z.number().int().nonnegative().optional(),
  taxCents: z.number().int().nonnegative().optional(),
  discountCents: z.number().int().nonnegative().optional(),
  externalReference: z.string().max(200).optional(),
  documentUrl: z.string().url().optional(),
  notes: z.string().max(2000).optional(),
});
export type UpdateInvoiceInput = z.infer<typeof UpdateInvoiceSchema>;

export const CreateReceivableSchema = z.object({
  invoiceId: z.string().min(1),
  receivableNumber: z.string().min(1).max(50),
  externalReference: z.string().max(200).optional(),
  dueDate: z.string().datetime(),
  expectedDate: z.string().datetime().optional(),
  totalCents: z.number().int().positive(),
  notes: z.string().max(2000).optional(),
});
export type CreateReceivableInput = z.infer<typeof CreateReceivableSchema>;

export const CreatePaymentSchema = z.object({
  receivableId: z.string().min(1),
  paymentReference: z.string().max(100).optional(),
  externalReference: z.string().max(200).optional(),
  amountCents: z.number().int().positive(),
  receivedAt: z.string().datetime(),
  paymentMethod: z.string().max(50).optional(),
  bankReference: z.string().max(200).optional(),
  notes: z.string().max(2000).optional(),
});
export type CreatePaymentInput = z.infer<typeof CreatePaymentInput>;

export const CreateOperationalCostSchema = z.object({
  postWinCaseId: z.string().min(1),
  category: OperationalCostCategorySchema,
  description: z.string().min(1).max(500),
  amountCents: z.number().int().positive(),
  occurredAt: z.string().datetime(),
  purchaseOrderId: z.string().optional(),
  contractDeliveryId: z.string().optional(),
  invoiceId: z.string().optional(),
  notes: z.string().max(2000).optional(),
});
export type CreateOperationalCostInput = z.infer<typeof CreateOperationalCostInput>;

// ─── Errors ───────────────────────────────────────────────────────────────────

class FinancialError extends Error {
  constructor(
    message: string,
    public code: string,
    public statusCode: number = 400
  ) {
    super(message);
    this.name = "FinancialError";
  }
}

// ─── Invoice Service ───────────────────────────────────────────────────────────

export class InvoiceService {
  /**
   * Create invoice with items atomically
   * Validates billing eligibility based on accepted quantities
   */
  async create(userId: string, data: CreateInvoiceInput) {
    // Validate PostWinCase ownership
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: data.postWinCaseId, userId },
    });
    if (!postWinCase) {
      throw new FinancialError("Caso não encontrado", "CASO_NAO_ENCONTRADO", 404);
    }

    // Check for duplicate invoice number
    const existing = await prisma.invoice.findUnique({
      where: {
        userId_invoiceNumber_series: {
          userId,
          invoiceNumber: data.invoiceNumber,
          series: data.series || null,
        },
      },
    });
    if (existing) {
      throw new FinancialError(
        "Número de nota fiscal já existe",
        "INVOICE_DUPLICADA",
        409
      );
    }

    // Validate items eligibility
    for (const item of data.items) {
      if (item.acceptanceId) {
        // Validate acceptance belongs to this PostWinCase
        const acceptance = await prisma.acceptance.findFirst({
          where: {
            id: item.acceptanceId,
            contractDelivery: {
              postWinCaseId: data.postWinCaseId,
            },
          },
        });
        if (!acceptance) {
          throw new FinancialError(
            `Aceite ${item.acceptanceId} não pertence a este caso`,
            "ACEITE_INVALIDO",
            400
          );
        }

        // Check billing eligibility (accepted quantity)
        const acceptedQty = Number(acceptance.acceptedQuantity ?? 0);
        if (item.quantity > acceptedQty) {
          throw new FinancialError(
            `Quantidade ${item.quantity} excede quantidade aceita ${acceptedQty}`,
            "QUANTIDADE_EXCEDIDA",
            400
          );
        }
      }

      if (item.executionItemId) {
        const execItem = await prisma.executionItem.findFirst({
          where: { id: item.executionItemId, postWinCaseId: data.postWinCaseId },
        });
        if (!execItem) {
          throw new FinancialError(
            `Item de execução não pertence a este caso`,
            "EXECUTION_ITEM_INVALIDO",
            400
          );
        }
      }
    }

    // Calculate totals
    const subtotal = data.items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);
    const subtotalCents = data.subtotalCents ?? subtotal;
    const taxCents = data.taxCents ?? 0;
    const discountCents = data.discountCents ?? 0;
    const totalCents = subtotalCents + taxCents - discountCents;

    return prisma.$transaction(async (tx) => {
      // Create invoice
      const invoice = await tx.invoice.create({
        data: {
          userId,
          postWinCaseId: data.postWinCaseId,
          invoiceNumber: data.invoiceNumber,
          series: data.series,
          issuedAt: new Date(data.issuedAt),
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          subtotalCents,
          taxCents,
          discountCents,
          totalCents,
          externalReference: data.externalReference,
          documentUrl: data.documentUrl,
          notes: data.notes,
          status: "DRAFT",
        },
      });

      // Create items
      for (const item of data.items) {
        await tx.invoiceItem.create({
          data: {
            invoiceId: invoice.id,
            executionItemId: item.executionItemId,
            deliveryItemId: item.deliveryItemId,
            acceptanceId: item.acceptanceId,
            supplyOrderItemId: item.supplyOrderItemId,
            description: item.description,
            brand: item.brand,
            model: item.model,
            unit: item.unit,
            quantity: new Decimal(item.quantity),
            unitPriceCents: item.unitPriceCents,
            totalCents: Math.round(item.quantity * item.unitPriceCents),
          },
        });
      }

      return this.getById(userId, invoice.id);
    });
  }

  /**
   * Issue invoice (change status to ISSUED)
   */
  async issue(userId: string, invoiceId: string) {
    const invoice = await prisma.invoice.findFirst({
      where: { id: invoiceId, userId },
    });
    if (!invoice) {
      throw new FinancialError("Nota fiscal não encontrada", "INVOICE_NAO_ENCONTRADA", 404);
    }
    if (invoice.status !== "DRAFT") {
      throw new FinancialError(
        "Apenas notas em rascunho podem ser emitidas",
        "STATUS_INVALIDO",
        400
      );
    }

    return prisma.invoice.update({
      where: { id: invoiceId },
      data: { status: "ISSUED" },
      include: { items: true },
    });
  }

  /**
   * Cancel invoice
   */
  async cancel(userId: string, invoiceId: string) {
    const invoice = await prisma.invoice.findFirst({
      where: { id: invoiceId, userId },
    });
    if (!invoice) {
      throw new FinancialError("Nota fiscal não encontrada", "INVOICE_NAO_ENCONTRADA", 404);
    }
    if (!["DRAFT", "ISSUED"].includes(invoice.status)) {
      throw new FinancialError(
        "Status não permite cancelamento",
        "CANCELAMENTO_NAO_PERMITIDO",
        400
      );
    }

    return prisma.$transaction(async (tx) => {
      // Update invoice status
      const updated = await tx.invoice.update({
        where: { id: invoiceId },
        data: { status: "CANCELLED" },
      });

      // Cancel related receivables
      await tx.receivable.updateMany({
        where: { invoiceId, status: { in: ["OPEN", "PARTIALLY_PAID"] } },
        data: { status: "CANCELLED" },
      });

      return updated;
    });
  }

  /**
   * Get invoice by ID
   */
  async getById(userId: string, invoiceId: string) {
    const invoice = await prisma.invoice.findFirst({
      where: { id: invoiceId, userId },
      include: {
        items: true,
        receivables: true,
      },
    });
    if (!invoice) {
      throw new FinancialError("Nota fiscal não encontrada", "INVOICE_NAO_ENCONTRADA", 404);
    }
    return invoice;
  }

  /**
   * List invoices with filters
   */
  async list(userId: string, options?: {
    postWinCaseId?: string;
    status?: InvoiceStatus;
    limit?: number;
    offset?: number;
  }) {
    const where: any = { userId };
    if (options?.postWinCaseId) where.postWinCaseId = options.postWinCaseId;
    if (options?.status) where.status = options.status;

    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: {
          items: true,
          _count: { select: { receivables: true } },
        },
        orderBy: { issuedAt: "desc" },
        take: options?.limit ?? 50,
        skip: options?.offset ?? 0,
      }),
      prisma.invoice.count({ where }),
    ]);

    return { invoices, total };
  }

  /**
   * Calculate billing balance for an execution item
   */
  async getBillingBalance(userId: string, executionItemId: string): Promise<{
    acceptedQuantity: number;
    invoicedQuantity: number;
    availableQuantity: number;
  }> {
    const execItem = await prisma.executionItem.findFirst({
      where: { id: executionItemId, postWinCase: { userId } },
      include: {
        invoiceItems: {
          where: {
            invoice: { status: { in: ["DRAFT", "ISSUED"] } },
          },
        },
        supplyOrderItems: {
          include: {
            deliveryItems: {
              include: {
                acceptances: {
                  where: { status: { in: ["ACCEPTED", "PARTIALLY_ACCEPTED"] } },
                },
              },
            },
          },
        },
      },
    });
    if (!execItem) {
      throw new FinancialError("Item não encontrado", "ITEM_NAO_ENCONTRADO", 404);
    }

    // Sum accepted quantities from all acceptances
    let acceptedQuantity = 0;
    for (const soi of execItem.supplyOrderItems) {
      for (const di of soi.deliveryItems) {
        for (const acc of di.acceptances) {
          acceptedQuantity += Number(acc.acceptedQuantity ?? 0);
        }
      }
    }

    // Sum invoiced quantities
    const invoicedQuantity = execItem.invoiceItems.reduce(
      (sum, item) => sum + Number(item.quantity),
      0
    );

    return {
      acceptedQuantity,
      invoicedQuantity,
      availableQuantity: Math.max(0, acceptedQuantity - invoicedQuantity),
    };
  }
}

// ─── Receivable Service ────────────────────────────────────────────────────────

export class ReceivableService {
  /**
   * Create receivable for an invoice
   */
  async create(userId: string, data: CreateReceivableInput) {
    // Validate invoice ownership
    const invoice = await prisma.invoice.findFirst({
      where: { id: data.invoiceId, userId },
    });
    if (!invoice) {
      throw new FinancialError("Nota fiscal não encontrada", "INVOICE_NAO_ENCONTRADA", 404);
    }
    if (invoice.status !== "ISSUED") {
      throw new FinancialError(
        "Nota fiscal deve estar emitida para criar recebimento",
        "INVOICE_NAO_EMITIDA",
        400
      );
    }

    // Check for duplicate
    const existing = await prisma.receivable.findUnique({
      where: {
        userId_receivableNumber: {
          userId,
          receivableNumber: data.receivableNumber,
        },
      },
    });
    if (existing) {
      throw new FinancialError(
        "Número de receivable já existe",
        "RECEIVABLE_DUPLICADO",
        409
      );
    }

    return prisma.receivable.create({
      data: {
        userId,
        invoiceId: data.invoiceId,
        receivableNumber: data.receivableNumber,
        externalReference: data.externalReference,
        dueDate: new Date(data.dueDate),
        expectedDate: data.expectedDate ? new Date(data.expectedDate) : null,
        totalCents: data.totalCents,
        paidCents: 0,
        outstandingCents: data.totalCents,
        status: "OPEN",
        notes: data.notes,
      },
      include: {
        invoice: true,
        payments: true,
      },
    });
  }

  /**
   * Get receivable by ID
   */
  async getById(userId: string, receivableId: string) {
    const receivable = await prisma.receivable.findFirst({
      where: { id: receivableId, userId },
      include: {
        invoice: true,
        payments: true,
      },
    });
    if (!receivable) {
      throw new FinancialError("Receivable não encontrado", "RECEIVABLE_NAO_ENCONTRADO", 404);
    }
    return receivable;
  }

  /**
   * List receivables with filters
   */
  async list(userId: string, options?: {
    postWinCaseId?: string;
    invoiceId?: string;
    status?: ReceivableStatus;
    overdue?: boolean;
    limit?: number;
    offset?: number;
  }) {
    const where: any = { userId };
    if (options?.postWinCaseId) {
      where.invoice = { postWinCaseId: options.postWinCaseId };
    }
    if (options?.invoiceId) where.invoiceId = options.invoiceId;
    if (options?.status) where.status = options.status;

    const [receivables, total] = await Promise.all([
      prisma.receivable.findMany({
        where,
        include: {
          invoice: true,
          _count: { select: { payments: true } },
        },
        orderBy: { dueDate: "asc" },
        take: options?.limit ?? 50,
        skip: options?.offset ?? 0,
      }),
      prisma.receivable.count({ where }),
    ]);

    // Calculate overdue status dynamically
    const now = new Date();
    return {
      receivables: receivables.map((r) => ({
        ...r,
        isOverdue: r.status === "OPEN" && r.outstandingCents > 0 && r.dueDate < now,
      })),
      total,
    };
  }

  /**
   * Cancel receivable
   */
  async cancel(userId: string, receivableId: string) {
    const receivable = await prisma.receivable.findFirst({
      where: { id: receivableId, userId },
    });
    if (!receivable) {
      throw new FinancialError("Receivable não encontrado", "RECEIVABLE_NAO_ENCONTRADO", 404);
    }
    if (receivable.status === "PAID") {
      throw new FinancialError(
        "Receivable quitado não pode ser cancelado",
        "CANCELAMENTO_NAO_PERMITIDO",
        400
      );
    }

    return prisma.receivable.update({
      where: { id: receivableId },
      data: { status: "CANCELLED" },
    });
  }
}

// ─── Payment Service ───────────────────────────────────────────────────────────

export class PaymentService {
  /**
   * Register payment
   */
  async create(userId: string, data: CreatePaymentSchema) {
    // Validate receivable ownership
    const receivable = await prisma.receivable.findFirst({
      where: { id: data.receivableId },
      include: { invoice: true },
    });
    if (!receivable || receivable.invoice.userId !== userId) {
      throw new FinancialError("Receivable não encontrado", "RECEIVABLE_NAO_ENCONTRADO", 404);
    }
    if (receivable.status === "CANCELLED") {
      throw new FinancialError(
        "Receivable cancelado não aceita pagamentos",
        "RECEIVABLE_CANCELADO",
        400
      );
    }

    // Check overpayment
    if (data.amountCents > receivable.outstandingCents) {
      throw new FinancialError(
        `Valor ${data.amountCents} excede saldo pendente ${receivable.outstandingCents}`,
        "OVERPAYMENT",
        400
      );
    }

    return prisma.$transaction(async (tx) => {
      // Create payment
      const payment = await tx.payment.create({
        data: {
          userId,
          receivableId: data.receivableId,
          paymentReference: data.paymentReference,
          externalReference: data.externalReference,
          amountCents: data.amountCents,
          receivedAt: new Date(data.receivedAt),
          paymentMethod: data.paymentMethod,
          bankReference: data.bankReference,
          notes: data.notes,
          status: "RECEIVED",
        },
      });

      // Update receivable
      const newPaidCents = receivable.paidCents + data.amountCents;
      const newOutstandingCents = receivable.totalCents - newPaidCents;

      let newStatus: ReceivableStatus = "OPEN";
      if (newOutstandingCents === 0) {
        newStatus = "PAID";
      } else if (newPaidCents > 0) {
        newStatus = "PARTIALLY_PAID";
      }

      await tx.receivable.update({
        where: { id: data.receivableId },
        data: {
          paidCents: newPaidCents,
          outstandingCents: newOutstandingCents,
          status: newStatus,
          paidAt: newOutstandingCents === 0 ? new Date(data.receivedAt) : undefined,
        },
      });

      return payment;
    });
  }

  /**
   * Reverse payment
   */
  async reverse(userId: string, paymentId: string) {
    const payment = await prisma.payment.findFirst({
      where: { id: paymentId },
      include: { receivable: true },
    });
    if (!payment || payment.receivable.invoice.userId !== userId) {
      throw new FinancialError("Pagamento não encontrado", "PAGAMENTO_NAO_ENCONTRADO", 404);
    }
    if (payment.status !== "RECEIVED") {
      throw new FinancialError(
        "Apenas pagamentos recebidos podem ser estornados",
        "REVERSO_NAO_PERMITIDO",
        400
      );
    }

    return prisma.$transaction(async (tx) => {
      // Reverse payment
      await tx.payment.update({
        where: { id: paymentId },
        data: { status: "REVERSED" },
      });

      // Recalculate receivable
      const receivable = await tx.receivable.findUnique({
        where: { id: payment.receivableId },
      });
      if (receivable) {
        const newPaidCents = receivable.paidCents - payment.amountCents;
        const newOutstandingCents = receivable.totalCents - newPaidCents;

        let newStatus: ReceivableStatus = "OPEN";
        if (newOutstandingCents === 0) {
          newStatus = "PAID";
        } else if (newPaidCents > 0) {
          newStatus = "PARTIALLY_PAID";
        }

        await tx.receivable.update({
          where: { id: payment.receivableId },
          data: {
            paidCents: newPaidCents,
            outstandingCents: newOutstandingCents,
            status: newStatus,
            paidAt: null,
          },
        });
      }

      return { reversed: true, paymentId };
    });
  }

  /**
   * Get payment by ID
   */
  async getById(userId: string, paymentId: string) {
    const payment = await prisma.payment.findFirst({
      where: { id: paymentId },
      include: {
        receivable: {
          include: { invoice: true },
        },
      },
    });
    if (!payment || payment.receivable.invoice.userId !== userId) {
      throw new FinancialError("Pagamento não encontrado", "PAGAMENTO_NAO_ENCONTRADO", 404);
    }
    return payment;
  }
}

// ─── Operational Cost Service ──────────────────────────────────────────────────

export class OperationalCostService {
  /**
   * Create operational cost
   */
  async create(userId: string, data: CreateOperationalCostInput) {
    // Validate PostWinCase ownership
    const postWinCase = await prisma.postWinCase.findFirst({
      where: { id: data.postWinCaseId, userId },
    });
    if (!postWinCase) {
      throw new FinancialError("Caso não encontrado", "CASO_NAO_ENCONTRADO", 404);
    }

    return prisma.operationalCost.create({
      data: {
        userId,
        postWinCaseId: data.postWinCaseId,
        category: data.category,
        description: data.description,
        amountCents: data.amountCents,
        occurredAt: new Date(data.occurredAt),
        purchaseOrderId: data.purchaseOrderId,
        contractDeliveryId: data.contractDeliveryId,
        invoiceId: data.invoiceId,
        notes: data.notes,
      },
    });
  }

  /**
   * Update operational cost
   */
  async update(userId: string, costId: string, data: {
    category?: OperationalCostCategory;
    description?: string;
    amountCents?: number;
    occurredAt?: string;
    notes?: string;
  }) {
    const cost = await prisma.operationalCost.findFirst({
      where: { id: costId, userId },
    });
    if (!cost) {
      throw new FinancialError("Custo não encontrado", "CUSTO_NAO_ENCONTRADO", 404);
    }

    return prisma.operationalCost.update({
      where: { id: costId },
      data: {
        category: data.category ?? cost.category,
        description: data.description ?? cost.description,
        amountCents: data.amountCents ?? cost.amountCents,
        occurredAt: data.occurredAt ? new Date(data.occurredAt) : cost.occurredAt,
        notes: data.notes ?? cost.notes,
      },
    });
  }

  /**
   * Cancel operational cost
   */
  async cancel(userId: string, costId: string) {
    const cost = await prisma.operationalCost.findFirst({
      where: { id: costId, userId },
    });
    if (!cost) {
      throw new FinancialError("Custo não encontrado", "CUSTO_NAO_ENCONTRADO", 404);
    }

    return prisma.operationalCost.delete({
      where: { id: costId },
    });
  }

  /**
   * List operational costs
   */
  async list(userId: string, options?: {
    postWinCaseId?: string;
    category?: OperationalCostCategory;
    limit?: number;
    offset?: number;
  }) {
    const where: any = { userId };
    if (options?.postWinCaseId) where.postWinCaseId = options.postWinCaseId;
    if (options?.category) where.category = options.category;

    const [costs, total] = await Promise.all([
      prisma.operationalCost.findMany({
        where,
        orderBy: { occurredAt: "desc" },
        take: options?.limit ?? 50,
        skip: options?.offset ?? 0,
      }),
      prisma.operationalCost.count({ where }),
    ]);

    return { costs, total };
  }
}

// ─── Singleton instances ───────────────────────────────────────────────────────

export const invoiceService = new InvoiceService();
export const receivableService = new ReceivableService();
export const paymentService = new PaymentService();
export const operationalCostService = new OperationalCostService();
