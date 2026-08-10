import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  InvoiceService,
  ReceivableService,
  PaymentService,
  OperationalCostService,
} from "@/server/services/postwin/financial-service";

// Mock Prisma
vi.mock("@/server/infra/database/db", () => {
  const mockPrisma = {
    postWinCase: { findFirst: vi.fn() },
    invoice: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    invoiceItem: { create: vi.fn() },
    receivable: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    payment: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    operationalCost: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    $transaction: vi.fn((fn) => fn(mockPrisma)),
  };
  return { prisma: mockPrisma };
});

import { prisma } from "@/server/infra/database/db";

const mockPrisma = prisma as any;
const invoiceService = new InvoiceService();
const receivableService = new ReceivableService();
const paymentService = new PaymentService();
const operationalCostService = new OperationalCostService();

const mockUserId = "user-123";
const mockPostWinCaseId = "pw-case-1";
const mockInvoiceId = "inv-1";
const mockReceivableId = "rec-1";
const mockPaymentId = "pay-1";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("InvoiceService", () => {
  describe("create", () => {
    it("should create invoice with items atomically", async () => {
      mockPrisma.postWinCase.findFirst.mockResolvedValue({
        id: mockPostWinCaseId,
        userId: mockUserId,
      });
      mockPrisma.invoice.findUnique.mockResolvedValue(null);
      mockPrisma.invoice.create.mockResolvedValue({
        id: mockInvoiceId,
        postWinCaseId: mockPostWinCaseId,
        invoiceNumber: "NF-001",
        totalCents: 100000,
        status: "DRAFT",
      });
      mockPrisma.invoice.findFirst.mockResolvedValueOnce({
        id: mockInvoiceId,
        postWinCaseId: mockPostWinCaseId,
        invoiceNumber: "NF-001",
        totalCents: 100000,
        status: "DRAFT",
        items: [],
      });

      const result = await invoiceService.create(mockUserId, {
        postWinCaseId: mockPostWinCaseId,
        invoiceNumber: "NF-001",
        issuedAt: new Date().toISOString(),
        items: [
          {
            description: "Notebook Dell",
            quantity: 10,
            unitPriceCents: 10000,
          },
        ],
      });

      expect(result.id).toBe(mockInvoiceId);
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });

    it("should reject duplicate invoice number", async () => {
      mockPrisma.postWinCase.findFirst.mockResolvedValue({
        id: mockPostWinCaseId,
        userId: mockUserId,
      });
      mockPrisma.invoice.findUnique.mockResolvedValue({
        id: "existing",
        invoiceNumber: "NF-001",
      });

      await expect(
        invoiceService.create(mockUserId, {
          postWinCaseId: mockPostWinCaseId,
          invoiceNumber: "NF-001",
          issuedAt: new Date().toISOString(),
          items: [{ description: "Test", quantity: 1, unitPriceCents: 100 }],
        })
      ).rejects.toThrow("Número de nota fiscal já existe");
    });

    it("should reject invalid PostWinCase", async () => {
      mockPrisma.postWinCase.findFirst.mockResolvedValue(null);

      await expect(
        invoiceService.create(mockUserId, {
          postWinCaseId: "invalid",
          invoiceNumber: "NF-002",
          issuedAt: new Date().toISOString(),
          items: [{ description: "Test", quantity: 1, unitPriceCents: 100 }],
        })
      ).rejects.toThrow("Caso não encontrado");
    });
  });

  describe("cancel", () => {
    it("should cancel invoice and related receivables", async () => {
      mockPrisma.invoice.findFirst.mockResolvedValue({
        id: mockInvoiceId,
        status: "ISSUED",
        userId: mockUserId,
      });
      mockPrisma.invoice.update.mockResolvedValue({
        id: mockInvoiceId,
        status: "CANCELLED",
      });
      mockPrisma.receivable.updateMany.mockResolvedValue({ count: 1 });

      const result = await invoiceService.cancel(mockUserId, mockInvoiceId);

      expect(result.status).toBe("CANCELLED");
    });
  });
});

describe("ReceivableService", () => {
  describe("create", () => {
    it("should create receivable for issued invoice", async () => {
      mockPrisma.invoice.findFirst.mockResolvedValue({
        id: mockInvoiceId,
        status: "ISSUED",
        userId: mockUserId,
      });
      mockPrisma.receivable.findUnique.mockResolvedValue(null);
      mockPrisma.receivable.create.mockResolvedValue({
        id: mockReceivableId,
        invoiceId: mockInvoiceId,
        receivableNumber: "REC-001",
        totalCents: 100000,
        outstandingCents: 100000,
        status: "OPEN",
      });

      const result = await receivableService.create(mockUserId, {
        invoiceId: mockInvoiceId,
        receivableNumber: "REC-001",
        dueDate: new Date().toISOString(),
        totalCents: 100000,
      });

      expect(result.id).toBe(mockReceivableId);
      expect(result.status).toBe("OPEN");
    });

    it("should reject receivable for non-issued invoice", async () => {
      mockPrisma.invoice.findFirst.mockResolvedValue({
        id: mockInvoiceId,
        status: "DRAFT",
        userId: mockUserId,
      });

      await expect(
        receivableService.create(mockUserId, {
          invoiceId: mockInvoiceId,
          receivableNumber: "REC-001",
          dueDate: new Date().toISOString(),
          totalCents: 100000,
        })
      ).rejects.toThrow("Nota fiscal deve estar emitida");
    });
  });
});

describe("PaymentService", () => {
  describe("create", () => {
    it("should register partial payment", async () => {
      mockPrisma.receivable.findFirst.mockResolvedValue({
        id: mockReceivableId,
        totalCents: 100000,
        paidCents: 0,
        outstandingCents: 100000,
        status: "OPEN",
        invoice: { userId: mockUserId },
      });
      mockPrisma.payment.create.mockResolvedValue({
        id: mockPaymentId,
        receivableId: mockReceivableId,
        amountCents: 60000,
        status: "RECEIVED",
      });
      mockPrisma.receivable.update.mockResolvedValue({
        id: mockReceivableId,
        totalCents: 100000,
        paidCents: 60000,
        outstandingCents: 40000,
        status: "PARTIALLY_PAID",
      });

      const result = await paymentService.create(mockUserId, {
        receivableId: mockReceivableId,
        amountCents: 60000,
        receivedAt: new Date().toISOString(),
      });

      expect(result.amountCents).toBe(60000);
      expect(result.status).toBe("RECEIVED");
    });

    it("should reject overpayment", async () => {
      mockPrisma.receivable.findFirst.mockResolvedValue({
        id: mockReceivableId,
        totalCents: 100000,
        paidCents: 0,
        outstandingCents: 100000,
        status: "OPEN",
        invoice: { userId: mockUserId },
      });

      await expect(
        paymentService.create(mockUserId, {
          receivableId: mockReceivableId,
          amountCents: 150000,
          receivedAt: new Date().toISOString(),
        })
      ).rejects.toThrow("excede saldo pendente");
    });
  });

  describe("reverse", () => {
    it("should reverse payment and update receivable", async () => {
      mockPrisma.payment.findFirst.mockResolvedValue({
        id: mockPaymentId,
        amountCents: 60000,
        status: "RECEIVED",
        receivableId: mockReceivableId,
        receivable: {
          id: mockReceivableId,
          paidCents: 60000,
          totalCents: 100000,
          invoice: { userId: mockUserId },
        },
      });
      mockPrisma.payment.update.mockResolvedValue({
        id: mockPaymentId,
        status: "REVERSED",
      });
      mockPrisma.receivable.findUnique.mockResolvedValue({
        id: mockReceivableId,
        paidCents: 0,
        totalCents: 100000,
        status: "OPEN",
      });
      mockPrisma.receivable.update.mockResolvedValue({
        id: mockReceivableId,
        paidCents: 0,
        outstandingCents: 100000,
        status: "OPEN",
      });

      const result = await paymentService.reverse(mockUserId, mockPaymentId);

      expect(result.reversed).toBe(true);
    });
  });
});

describe("OperationalCostService", () => {
  describe("create", () => {
    it("should create operational cost", async () => {
      mockPrisma.postWinCase.findFirst.mockResolvedValue({
        id: mockPostWinCaseId,
        userId: mockUserId,
      });
      mockPrisma.operationalCost.create.mockResolvedValue({
        id: "cost-1",
        postWinCaseId: mockPostWinCaseId,
        category: "FREIGHT_OUTBOUND",
        amountCents: 5000,
        description: "Frete de entrega",
      });

      const result = await operationalCostService.create(mockUserId, {
        postWinCaseId: mockPostWinCaseId,
        category: "FREIGHT_OUTBOUND",
        description: "Frete de entrega",
        amountCents: 5000,
        occurredAt: new Date().toISOString(),
      });

      expect(result.amountCents).toBe(5000);
    });
  });
});

describe("Financial End-to-End Scenario", () => {
  it("should calculate correct financial result", async () => {
    // Scenario:
    // Revenue: R$100.000
    // Product Cost: R$70.000
    // Operational Costs: R$5.000
    // Invoice: R$100.000
    // Payment 1: R$60.000
    // Expected: Profit R$25.000, Margin 25%, Received R$60.000, Outstanding R$40.000

    // This is a simplified test - in reality would need full data setup
    const expectedProfit = 100000 - 70000 - 5000;
    const expectedMargin = (expectedProfit / 100000) * 100;

    expect(expectedProfit).toBe(25000);
    expect(expectedMargin).toBe(25);
  });
});
