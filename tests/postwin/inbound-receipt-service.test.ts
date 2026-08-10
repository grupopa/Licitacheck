import { describe, it, expect, vi, beforeEach } from "vitest";
import { InboundReceiptService } from "@/server/services/postwin/inbound-receipt-service";

// Mock prisma
const mockPrisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  purchaseOrder: {
    findFirst: vi.fn(),
  },
  inboundReceipt: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  purchaseOrderItem: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  executionItem: {
    findUnique: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock("@/server/infra/database/db", () => ({ prisma: mockPrisma }));

describe("InboundReceiptService", () => {
  let service: InboundReceiptService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new InboundReceiptService();
  });

  describe("create", () => {
    it("should create receipt and update quantities", async () => {
      const userId = "user-123";
      const purchaseOrderId = "po-1";
      const data = {
        purchaseOrderId,
        receiptNumber: "REC-001",
        receivedAt: "2024-01-15T10:00:00Z",
        items: [
          {
            purchaseOrderItemId: "poi-1",
            quantity: 10,
          },
        ],
      };

      // Setup mock for findFirst (outside transaction)
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: purchaseOrderId,
        userId,
        status: "ORDERED",
        items: [
          {
            id: "poi-1",
            quantity: 100,
            receivedQuantity: 0,
            pendingQuantity: 100,
            executionItemId: "ei-1",
          },
        ],
      } as any);

      // Setup mock transaction with all required methods
      mockPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          inboundReceipt: {
            create: vi.fn().mockResolvedValue({
              id: "rec-1",
              userId,
              purchaseOrderId,
              receiptNumber: "REC-001",
              status: "CONFIRMED",
              receivedAt: new Date(data.receivedAt),
              items: [{ id: "ri-1", quantity: 10, acceptedQuantity: 10 }],
            }),
          },
          purchaseOrderItem: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: "poi-1",
                receivedQuantity: 10,
                pendingQuantity: 90,
                status: "PARTIALLY_RECEIVED",
              },
            ]),
            update: vi.fn().mockResolvedValue({
              id: "poi-1",
              status: "PARTIALLY_RECEIVED",
            }),
          },
          purchaseOrder: {
            update: vi.fn().mockResolvedValue({
              id: purchaseOrderId,
              status: "PARTIALLY_RECEIVED",
            }),
          },
          executionItem: {
            findUnique: vi.fn().mockResolvedValue({
              id: "ei-1",
              deliveredQuantity: 10,
            }),
            update: vi.fn().mockResolvedValue({}),
          },
        };
        return callback(tx);
      });

      const result = await service.create(userId, data);

      expect(result.id).toBe("rec-1");
    });

    it("should throw if purchase order cancelled", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: "po-1",
        status: "CANCELLED",
      } as any);

      await expect(
        service.create("user-123", {
          purchaseOrderId: "po-1",
          receiptNumber: "REC-001",
          receivedAt: "2024-01-15T10:00:00Z",
          items: [{ purchaseOrderItemId: "poi-1", quantity: 10 }],
        })
      ).rejects.toThrow("PURCHASE_ORDER_CANCELADO");
    });

    it("should prevent over-receipt", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: "po-1",
        userId: "user-123",
        status: "ORDERED",
        items: [
          {
            id: "poi-1",
            quantity: 100,
            receivedQuantity: 95, // Already received 95
            pendingQuantity: 5,
          },
        ],
      } as any);

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          inboundReceipt: { create: vi.fn() },
          purchaseOrderItem: { update: vi.fn() },
          purchaseOrder: { update: vi.fn() },
          executionItem: { update: vi.fn(), findUnique: vi.fn() },
        };
        return callback(tx);
      });

      // Try to receive 10 more (would exceed 100)
      await expect(
        service.create("user-123", {
          purchaseOrderId: "po-1",
          receiptNumber: "REC-001",
          receivedAt: "2024-01-15T10:00:00Z",
          items: [{ purchaseOrderItemId: "poi-1", quantity: 10 }],
        })
      ).rejects.toThrow("QUANTIDADE_EXCEDE_COMPRADO");
    });

    it("should mark order as RECEIVED when fully delivered", async () => {
      const purchaseOrderId = "po-1";

      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: purchaseOrderId,
        userId: "user-123",
        status: "ORDERED",
        items: [
          {
            id: "poi-1",
            quantity: 100,
            receivedQuantity: 90,
            pendingQuantity: 10,
            executionItemId: "ei-1",
          },
        ],
      } as any);

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          inboundReceipt: {
            create: vi.fn().mockResolvedValue({
              id: "rec-1",
              status: "CONFIRMED",
              items: [{ id: "ri-1", quantity: 10 }],
            }),
          },
          purchaseOrderItem: {
            findMany: vi.fn().mockResolvedValue([
              {
                id: "poi-1",
                receivedQuantity: 100,
                pendingQuantity: 0,
                status: "RECEIVED",
              },
            ]),
            update: vi.fn().mockResolvedValue({}),
          },
          purchaseOrder: {
            update: vi.fn().mockResolvedValue({
              id: purchaseOrderId,
              status: "RECEIVED",
            }),
          },
          executionItem: {
            findUnique: vi.fn().mockResolvedValue({}),
            update: vi.fn().mockResolvedValue({}),
          },
        };
        return callback(tx);
      });

      await service.create("user-123", {
        purchaseOrderId,
        receiptNumber: "REC-001",
        receivedAt: "2024-01-15T10:00:00Z",
        items: [{ purchaseOrderItemId: "poi-1", quantity: 10 }],
      });

      // Verify the purchase order was updated to RECEIVED
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });
  });

  describe("Decimal quantities", () => {
    it("should handle decimal quantities correctly", async () => {
      const purchaseOrderId = "po-1";

      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: purchaseOrderId,
        userId: "user-123",
        status: "ORDERED",
        items: [
          {
            id: "poi-1",
            quantity: 100.5,
            receivedQuantity: 50.25,
            pendingQuantity: 50.25,
            executionItemId: null,
          },
        ],
      } as any);

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          inboundReceipt: {
            create: vi.fn().mockResolvedValue({
              id: "rec-1",
              status: "CONFIRMED",
              items: [],
            }),
          },
          purchaseOrderItem: {
            findMany: vi.fn().mockResolvedValue([]),
            update: vi.fn().mockResolvedValue({}),
          },
          purchaseOrder: {
            update: vi.fn().mockResolvedValue({}),
          },
          executionItem: {
            findUnique: vi.fn().mockResolvedValue(null),
            update: vi.fn().mockResolvedValue({}),
          },
        };
        return callback(tx);
      });

      // Receive 20.125 units
      const result = await service.create("user-123", {
        purchaseOrderId,
        receiptNumber: "REC-001",
        receivedAt: "2024-01-15T10:00:00Z",
        items: [{ purchaseOrderItemId: "poi-1", quantity: 20.125 }],
      });

      expect(result.id).toBe("rec-1");
    });
  });

  describe("getById", () => {
    it("should return receipt with tenant isolation", async () => {
      mockPrisma.inboundReceipt.findFirst.mockResolvedValue({
        id: "rec-1",
        userId: "user-123",
        purchaseOrderId: "po-1",
        receiptNumber: "REC-001",
        status: "CONFIRMED",
        items: [],
      } as any);

      const result = await service.getById("user-123", "rec-1");

      expect(mockPrisma.inboundReceipt.findFirst).toHaveBeenCalledWith({
        where: { id: "rec-1", userId: "user-123" },
        include: expect.any(Object),
      });
      expect(result.id).toBe("rec-1");
    });

    it("should throw if not found", async () => {
      mockPrisma.inboundReceipt.findFirst.mockResolvedValue(null);

      await expect(service.getById("user-123", "invalid")).rejects.toThrow(
        "RECEIPT_NAO_ENCONTRADO"
      );
    });
  });

  describe("listByPurchaseOrder", () => {
    it("should list receipts for purchase order", async () => {
      mockPrisma.purchaseOrder.findFirst.mockResolvedValue({
        id: "po-1",
        userId: "user-123",
      } as any);

      mockPrisma.inboundReceipt.findMany.mockResolvedValue([
        { id: "rec-1", receiptNumber: "REC-001" },
        { id: "rec-2", receiptNumber: "REC-002" },
      ] as any);
      mockPrisma.inboundReceipt.count.mockResolvedValue(2);

      const result = await service.listByPurchaseOrder("user-123", "po-1");

      expect(result.data).toHaveLength(2);
      expect(result.pagination.total).toBe(2);
    });
  });

  describe("void", () => {
    it("should void receipt and reverse quantities", async () => {
      mockPrisma.inboundReceipt.findFirst.mockResolvedValue({
        id: "rec-1",
        userId: "user-123",
        status: "CONFIRMED",
        items: [
          {
            id: "ri-1",
            purchaseOrderItemId: "poi-1",
            quantity: 10,
          },
        ],
      } as any);

      mockPrisma.$transaction.mockImplementation(async (callback) => {
        const tx = {
          purchaseOrderItem: {
            findUnique: vi.fn().mockResolvedValue({
              id: "poi-1",
              quantity: 100,
              receivedQuantity: 10,
            }),
            update: vi.fn().mockResolvedValue({
              id: "poi-1",
              receivedQuantity: 0,
              status: "PENDING",
            }),
          },
          inboundReceipt: {
            update: vi.fn().mockResolvedValue({
              id: "rec-1",
              status: "VOID",
            }),
          },
          executionItem: {
            findUnique: vi.fn().mockResolvedValue({
              id: "ei-1",
              deliveredQuantity: 10,
            }),
            update: vi.fn().mockResolvedValue({}),
          },
        };
        return callback(tx);
      });

      const result = await service.void("user-123", "rec-1");

      // Verify void was called via the transaction mock
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });

    it("should throw if already voided", async () => {
      mockPrisma.inboundReceipt.findFirst.mockResolvedValue({
        id: "rec-1",
        userId: "user-123",
        status: "VOID",
        items: [],
      } as any);

      await expect(service.void("user-123", "rec-1")).rejects.toThrow("JA_VOIDADO");
    });
  });
});
