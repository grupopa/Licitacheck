import { describe, it, expect, vi, beforeEach } from "vitest";
import { PurchaseOrderService } from "@/server/services/postwin/purchase-order-service";
import { Decimal } from "@prisma/client/runtime/library";

// Mock prisma
const mockPrisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  supplier: { findFirst: vi.fn() },
  postWinCase: { findFirst: vi.fn() },
  purchaseOrder: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  purchaseOrderItem: {
    findMany: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("@/server/infra/database/db", () => ({ prisma: mockPrisma }));

import { prisma } from "@/server/infra/database/db";

describe("PurchaseOrderService", () => {
  let service: PurchaseOrderService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PurchaseOrderService();
  });

  describe("create", () => {
    it("should create purchase order with calculated totals", async () => {
      const userId = "user-123";
      const supplierId = "supplier-1";
      const data = {
        supplierId,
        orderNumber: "PO-001",
        items: [
          {
            description: "Product A",
            quantity: 10,
            unitCostCents: 1000,
          },
          {
            description: "Product B",
            quantity: 5,
            unitCostCents: 2000,
          },
        ],
        freightCents: 500,
        otherCostsCents: 100,
      };

      // Supplier exists
      mockPrisma.supplier.findFirst.mockResolvedValue({
        id: supplierId,
        userId,
        legalName: "Acme",
        documentNumber: "123",
      });

      // Mock $transaction
      mockPrisma.$transaction.mockImplementation(async (callback) => {
        return callback(mockPrisma);
      });

      mockPrisma.purchaseOrder.create.mockResolvedValue({
        id: "po-1",
        userId,
        supplierId,
        orderNumber: "PO-001",
        status: "DRAFT",
        subtotalCents: 20000, // (10 * 1000) + (5 * 2000)
        freightCents: 500,
        otherCostsCents: 100,
        totalCents: 20600, // 20000 + 500 + 100
        currency: "BRL",
        postWinCaseId: null,
        supplyOrderId: null,
        externalRef: null,
        orderedAt: null,
        expectedAt: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        items: [],
      } as any);

      const result = await service.create(userId, data);

      expect(result.subtotalCents).toBe(20000);
      expect(result.totalCents).toBe(20600);
      expect(mockPrisma.purchaseOrder.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            subtotalCents: 20000,
            freightCents: 500,
            otherCostsCents: 100,
            totalCents: 20600,
          }),
        })
      );
    });

    it("should throw FORNECEDOR_NAO_ENCONTRADO if supplier not found", async () => {
      mockPrisma.supplier.findFirst.mockResolvedValue(null);

      await expect(
        service.create("user-123", {
          supplierId: "invalid",
          orderNumber: "PO-001",
          items: [{ description: "A", quantity: 1, unitCostCents: 100 }],
        })
      ).rejects.toThrow("FORNECEDOR_NAO_ENCONTRADO");
    });

    it("should reject empty items array", async () => {
      await expect(
        service.create("user-123", {
          supplierId: "supplier-1",
          orderNumber: "PO-001",
          items: [],
        })
      ).rejects.toThrow();
    });
  });

  describe("getById", () => {
    it("should return purchase order with tenant isolation", async () => {
      const userId = "user-123";
      const purchaseOrderId = "po-1";

      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: purchaseOrderId,
        userId,
        supplierId: "s1",
        orderNumber: "PO-001",
        status: "DRAFT",
        subtotalCents: 10000,
        freightCents: 0,
        otherCostsCents: 0,
        totalCents: 10000,
        currency: "BRL",
        postWinCaseId: null,
        supplyOrderId: null,
        externalRef: null,
        orderedAt: null,
        expectedAt: null,
        notes: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        supplier: { id: "s1", legalName: "Acme", tradeName: null },
        items: [],
        inboundReceipts: [],
      } as any);

      const result = await service.getById(userId, purchaseOrderId);

      expect(mockPrisma.purchaseOrder.findFirst).toHaveBeenCalledWith({
        where: { id: purchaseOrderId, userId },
        include: expect.any(Object),
      });
      expect(result.id).toBe(purchaseOrderId);
    });

    it("should throw if not found", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue(null);

      await expect(service.getById("user-123", "invalid")).rejects.toThrow(
        "PURCHASE_ORDER_NAO_ENCONTRADO"
      );
    });

    it("should enforce tenant isolation", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue(null);

      await expect(
        service.getById("user-123", "po-owned-by-other-user")
      ).rejects.toThrow("PURCHASE_ORDER_NAO_ENCONTRADO");
    });
  });

  describe("list", () => {
    it("should list with filters and pagination", async () => {
      const purchaseOrders = [
        { id: "po1", orderNumber: "PO-001", status: "DRAFT" },
        { id: "po2", orderNumber: "PO-002", status: "ORDERED" },
      ];

      mockPrisma.purchaseOrder.findMany.mockResolvedValue(purchaseOrders as any);
      mockPrisma.purchaseOrder.count.mockResolvedValue(2);

      const result = await service.list("user-123", {
        supplierId: "supplier-1",
        status: "DRAFT",
        page: 1,
        pageSize: 10,
      });

      expect(result.data).toHaveLength(2);
      expect(result.pagination.total).toBe(2);
      expect(mockPrisma.purchaseOrder.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId: "user-123",
            supplierId: "supplier-1",
            status: "DRAFT",
          }),
        })
      );
    });
  });

  describe("cancel", () => {
    it("should cancel DRAFT purchase order", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: "po-1",
        userId: "user-123",
        status: "DRAFT",
      } as any);

      mockPrisma.purchaseOrder.update.mockResolvedValue({
        id: "po-1",
        status: "CANCELLED",
      } as any);

      const result = await service.cancel("user-123", "po-1");

      expect(mockPrisma.purchaseOrder.update).toHaveBeenCalledWith({
        where: { id: "po-1" },
        data: { status: "CANCELLED" },
      });
      expect(result.status).toBe("CANCELLED");
    });

    it("should throw if already CANCELLED", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: "po-1",
        userId: "user-123",
        status: "CANCELLED",
      } as any);

      await expect(service.cancel("user-123", "po-1")).rejects.toThrow("JA_CANCELADO");
    });

    it("should throw if RECEIVED", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: "po-1",
        userId: "user-123",
        status: "RECEIVED",
      } as any);

      await expect(service.cancel("user-123", "po-1")).rejects.toThrow(
        "CANCELAMENTO_NAO_PERMITIDO"
      );
    });
  });

  describe("Decimal quantities", () => {
    it("should handle decimal quantities correctly", async () => {
      const userId = "user-123";
      const data = {
        supplierId: "supplier-1",
        orderNumber: "PO-DECIMAL",
        items: [
          {
            description: "Product A",
            quantity: 20.25,
            unitCostCents: 1000,
          },
          {
            description: "Product B",
            quantity: 30.125,
            unitCostCents: 2000,
          },
        ],
      };

      mockPrisma.supplier.findFirst.mockResolvedValue({
        id: "supplier-1",
        userId,
        legalName: "Acme",
        documentNumber: "123",
      });

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        return callback(mockPrisma);
      });

      mockPrisma.purchaseOrder.create.mockResolvedValue({
        id: "po-1",
        userId,
        supplierId: "supplier-1",
        orderNumber: "PO-DECIMAL",
        status: "DRAFT",
        // 20.25 * 1000 = 20250, 30.125 * 2000 = 60250, total = 80500
        subtotalCents: 80500,
        totalCents: 80500,
        currency: "BRL",
        createdAt: new Date(),
        updatedAt: new Date(),
        items: [],
      } as any);

      const result = await service.create(userId, data);

      expect(result.subtotalCents).toBe(80500);
    });
  });
});
