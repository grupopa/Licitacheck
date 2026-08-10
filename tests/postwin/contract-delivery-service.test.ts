import { describe, it, expect, vi, beforeEach } from "vitest";
import { Decimal } from "decimal.js";
import {
  ContractDeliveryService,
  AcceptanceService,
  CreateDeliveryInput,
  CreateAcceptanceInput,
} from "@/server/services/postwin/contract-delivery-service";

// Mock Prisma
vi.mock("@/server/infra/database/db", () => {
  const mockPrisma = {
    postWinCase: {
      findFirst: vi.fn(),
    },
    supplyOrder: {
      findFirst: vi.fn(),
    },
    executionItem: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    supplyOrderItem: {
      findFirst: vi.fn(),
    },
    contractDelivery: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    deliveryItem: {
      create: vi.fn(),
    },
    acceptance: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn((fn) => fn(mockPrisma)),
  };
  return { prisma: mockPrisma };
});

import { prisma } from "@/server/infra/database/db";

const mockPrisma = prisma as any;
const service = new ContractDeliveryService();
const acceptanceService = new AcceptanceService();

const mockUserId = "user-123";
const mockPostWinCaseId = "pw-case-1";
const mockSupplyOrderId = "so-1";
const mockExecutionItemId = "exec-1";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ContractDeliveryService", () => {
  describe("create", () => {
    it("should create delivery with items atomically", async () => {
      const deliveryData: CreateDeliveryInput = {
        postWinCaseId: mockPostWinCaseId,
        supplyOrderId: mockSupplyOrderId,
        deliveryNumber: "DEL-001",
        mode: "INTERNAL_FULFILLMENT",
        deliveryAddress: "Rua X, 100",
        deliveryCity: "São Paulo",
        deliveryState: "SP",
        items: [
          {
            executionItemId: mockExecutionItemId,
            description: "Notebook Dell",
            brand: "Dell",
            model: "Inspiron",
            unit: "un",
            deliveredQuantity: 10,
            unitValueCents: 500000,
          },
        ],
      };

      // Mock validations
      mockPrisma.postWinCase.findFirst.mockResolvedValue({
        id: mockPostWinCaseId,
        userId: mockUserId,
      });
      mockPrisma.supplyOrder.findFirst.mockResolvedValue({
        id: mockSupplyOrderId,
        postWinCaseId: mockPostWinCaseId,
      });
      mockPrisma.executionItem.findFirst.mockResolvedValue({
        id: mockExecutionItemId,
        postWinCaseId: mockPostWinCaseId,
      });
      mockPrisma.contractDelivery.findUnique.mockResolvedValue(null);

      // Mock creation
      mockPrisma.contractDelivery.create.mockResolvedValue({
        id: "delivery-1",
        ...deliveryData,
        userId: mockUserId,
        status: "DRAFT",
        createdAt: new Date(),
      });
      mockPrisma.deliveryItem.create.mockResolvedValue({
        id: "di-1",
        ...deliveryData.items[0],
        contractDeliveryId: "delivery-1",
      });

      // Mock getById after create
      mockPrisma.contractDelivery.findFirst.mockResolvedValueOnce({
        id: "delivery-1",
        ...deliveryData,
        userId: mockUserId,
        status: "DRAFT",
        items: [deliveryData.items[0]],
      });

      const result = await service.create(mockUserId, deliveryData);

      expect(result.id).toBe("delivery-1");
      expect(result.status).toBe("DRAFT");
      expect(mockPrisma.$transaction).toHaveBeenCalled();
    });

    it("should reject delivery with invalid PostWinCase", async () => {
      mockPrisma.postWinCase.findFirst.mockResolvedValue(null);

      await expect(
        service.create(mockUserId, {
          postWinCaseId: "invalid-case",
          deliveryNumber: "DEL-002",
          items: [{ description: "Test", deliveredQuantity: 5 }],
        })
      ).rejects.toThrow("Caso não encontrado");
    });

    it("should reject duplicate delivery number", async () => {
      mockPrisma.postWinCase.findFirst.mockResolvedValue({
        id: mockPostWinCaseId,
        userId: mockUserId,
      });
      mockPrisma.contractDelivery.findUnique.mockResolvedValue({
        id: "existing-delivery",
        userId: mockUserId,
        deliveryNumber: "DEL-001",
      });

      await expect(
        service.create(mockUserId, {
          postWinCaseId: mockPostWinCaseId,
          deliveryNumber: "DEL-001",
          items: [{ description: "Test", deliveredQuantity: 5 }],
        })
      ).rejects.toThrow("Número de entrega já existe");
    });

    it("should support DIRECT_SUPPLIER mode for drop shipping", async () => {
      mockPrisma.postWinCase.findFirst.mockResolvedValue({
        id: mockPostWinCaseId,
        userId: mockUserId,
      });
      mockPrisma.contractDelivery.findUnique.mockResolvedValue(null);
      mockPrisma.contractDelivery.create.mockResolvedValue({
        id: "delivery-drop",
        deliveryNumber: "DEL-DROP",
        mode: "DIRECT_SUPPLIER",
        userId: mockUserId,
        status: "DRAFT",
      });
      mockPrisma.deliveryItem.create.mockResolvedValue({
        id: "di-drop",
        description: "Impressora",
        deliveredQuantity: 50,
        contractDeliveryId: "delivery-drop",
      });
      mockPrisma.contractDelivery.findFirst.mockResolvedValueOnce({
        id: "delivery-drop",
        deliveryNumber: "DEL-DROP",
        mode: "DIRECT_SUPPLIER",
        userId: mockUserId,
        status: "DRAFT",
        items: [],
      });

      const result = await service.create(mockUserId, {
        postWinCaseId: mockPostWinCaseId,
        deliveryNumber: "DEL-DROP",
        mode: "DIRECT_SUPPLIER",
        items: [{ description: "Impressora", deliveredQuantity: 50 }],
      });

      expect(result.mode).toBe("DIRECT_SUPPLIER");
    });
  });

  describe("updateStatus", () => {
    it("should update status and allocate to execution items when delivered", async () => {
      const delivery = {
        id: "delivery-1",
        userId: mockUserId,
        status: "READY",
        items: [
          {
            id: "di-1",
            executionItemId: mockExecutionItemId,
            deliveredQuantity: new Decimal(10),
          },
        ],
      };

      mockPrisma.contractDelivery.findFirst.mockResolvedValue(delivery);
      mockPrisma.contractDelivery.update.mockResolvedValue({
        ...delivery,
        status: "DELIVERED",
      });
      mockPrisma.contractDelivery.findUnique.mockResolvedValue(delivery);
      mockPrisma.executionItem.findUnique.mockResolvedValue({
        id: mockExecutionItemId,
        awardedQuantity: new Decimal(100),
        deliveredQuantity: new Decimal(40),
      });
      mockPrisma.executionItem.update.mockResolvedValue({
        id: mockExecutionItemId,
        deliveredQuantity: new Decimal(50),
        status: "IN_PROGRESS",
      });

      await service.updateStatus(mockUserId, "delivery-1", {
        status: "DELIVERED",
        deliveredAt: new Date().toISOString(),
      });

      expect(mockPrisma.executionItem.update).toHaveBeenCalled();
      const updateCall = mockPrisma.executionItem.update.mock.calls[0];
      expect(updateCall[0].data.deliveredQuantity.toString()).toBe("50");
    });

    it("should reject cancellation of delivered delivery", async () => {
      mockPrisma.contractDelivery.findFirst.mockResolvedValue({
        id: "delivery-1",
        userId: mockUserId,
        status: "ACCEPTED",
      });

      await expect(
        service.updateStatus(mockUserId, "delivery-1", { status: "CANCELLED" })
      ).rejects.toThrow("Não é possível cancelar entrega já entregue ou aceita");
    });
  });

  describe("getDeliveryBalance", () => {
    it("should calculate correct balance for supply order items", async () => {
      mockPrisma.supplyOrder.findFirst.mockResolvedValue({
        id: mockSupplyOrderId,
        postWinCase: { userId: mockUserId },
        items: [
          {
            id: "soi-1",
            requestedQuantity: new Decimal(100),
            deliveryItems: [
              {
                deliveredQuantity: new Decimal(40),
                acceptances: [{ acceptedQuantity: new Decimal(40) }],
              },
              {
                deliveredQuantity: new Decimal(30),
                acceptances: [{ acceptedQuantity: new Decimal(25) }],
              },
            ],
          },
        ],
      });

      const balance = await service.getDeliveryBalance(mockUserId, mockSupplyOrderId);

      expect(balance).toHaveLength(1);
      expect(balance[0].requestedQuantity).toBe(100);
      expect(balance[0].deliveredQuantity).toBe(70);
      expect(balance[0].acceptedQuantity).toBe(65);
      expect(balance[0].pendingDelivery).toBe(30);
      expect(balance[0].pendingAcceptance).toBe(5);
    });

    it("should handle decimal quantities correctly", async () => {
      mockPrisma.supplyOrder.findFirst.mockResolvedValue({
        id: mockSupplyOrderId,
        postWinCase: { userId: mockUserId },
        items: [
          {
            id: "soi-decimal",
            requestedQuantity: new Decimal("100.5000"),
            deliveryItems: [
              {
                deliveredQuantity: new Decimal("20.2500"),
                acceptances: [{ acceptedQuantity: new Decimal("20.2500") }],
              },
              {
                deliveredQuantity: new Decimal("30.1250"),
                acceptances: [],
              },
            ],
          },
        ],
      });

      const balance = await service.getDeliveryBalance(mockUserId, mockSupplyOrderId);

      expect(balance[0].requestedQuantity).toBeCloseTo(100.5);
      expect(balance[0].deliveredQuantity).toBeCloseTo(50.375);
      expect(balance[0].pendingDelivery).toBeCloseTo(50.125);
    });
  });

  describe("delete", () => {
    it("should delete draft delivery", async () => {
      mockPrisma.contractDelivery.findFirst.mockResolvedValue({
        id: "delivery-1",
        userId: mockUserId,
        status: "DRAFT",
      });
      mockPrisma.contractDelivery.delete.mockResolvedValue({
        id: "delivery-1",
      });

      const result = await service.delete(mockUserId, "delivery-1");

      expect(result.deleted).toBe(true);
    });

    it("should reject deletion of non-draft delivery", async () => {
      mockPrisma.contractDelivery.findFirst.mockResolvedValue({
        id: "delivery-1",
        userId: mockUserId,
        status: "IN_TRANSIT",
      });

      await expect(service.delete(mockUserId, "delivery-1")).rejects.toThrow(
        "Apenas entregas em rascunho podem ser excluídas"
      );
    });
  });

  describe("tenant isolation", () => {
    it("should reject access to another tenant delivery", async () => {
      mockPrisma.contractDelivery.findFirst.mockResolvedValue(null);

      await expect(service.getById("other-user", "delivery-1")).rejects.toThrow(
        "Entrega não encontrada"
      );
    });
  });
});

describe("AcceptanceService", () => {
  describe("create", () => {
    it("should create acceptance with partial quantities", async () => {
      const delivery = {
        id: "delivery-1",
        userId: mockUserId,
        status: "DELIVERED",
        items: [
          {
            id: "di-1",
            deliveredQuantity: new Decimal(100),
            acceptances: [],
          },
        ],
      };

      mockPrisma.contractDelivery.findFirst.mockResolvedValue(delivery);
      mockPrisma.acceptance.findMany.mockResolvedValue([]);
      mockPrisma.acceptance.create.mockResolvedValue({
        id: "acc-1",
        contractDeliveryId: "delivery-1",
        deliveryItemId: "di-1",
        acceptedQuantity: new Decimal(95),
        rejectedQuantity: new Decimal(5),
        status: "PARTIALLY_ACCEPTED",
      });

      // Mock transaction with proper item includes
      mockPrisma.$transaction.mockImplementationOnce(async (fn: any) => {
        const txWithItems = {
          ...mockPrisma,
          contractDelivery: {
            ...mockPrisma.contractDelivery,
            findUnique: async () => ({
              ...delivery,
              items: [{ ...delivery.items[0], acceptances: [] }],
            }),
            update: mockPrisma.contractDelivery.update,
          },
        };
        const result = await fn(txWithItems);
        return result;
      });

      const result = await acceptanceService.create(mockUserId, {
        contractDeliveryId: "delivery-1",
        deliveryItemId: "di-1",
        acceptedQuantity: 95,
        rejectedQuantity: 5,
        acceptedBy: "João Silva",
        protocolNumber: "PROT-2026-001",
      });

      expect(result.acceptedQuantity?.toString()).toBe("95");
      expect(result.rejectedQuantity?.toString()).toBe("5");
      expect(result.status).toBe("PARTIALLY_ACCEPTED");
    });

    it("should reject over-acceptance", async () => {
      const delivery = {
        id: "delivery-1",
        userId: mockUserId,
        status: "DELIVERED",
        items: [{ id: "di-1", deliveredQuantity: new Decimal(100) }],
      };

      mockPrisma.contractDelivery.findFirst.mockResolvedValue(delivery);
      mockPrisma.acceptance.findMany.mockResolvedValue([
        { acceptedQuantity: new Decimal(90) },
      ]);

      await expect(
        acceptanceService.create(mockUserId, {
          contractDeliveryId: "delivery-1",
          deliveryItemId: "di-1",
          acceptedQuantity: 20, // 90 + 20 = 110 > 100
        })
      ).rejects.toThrow("Quantidade aceite excede saldo disponível");
    });

    it("should reject acceptance on non-delivered delivery", async () => {
      mockPrisma.contractDelivery.findFirst.mockResolvedValue({
        id: "delivery-1",
        userId: mockUserId,
        status: "DRAFT",
        items: [],
      });

      await expect(
        acceptanceService.create(mockUserId, {
          contractDeliveryId: "delivery-1",
          acceptedQuantity: 100,
        })
      ).rejects.toThrow("Entrega deve estar entregue ou pronta para aceite");
    });
  });
});

describe("Scenario Reference A - Full Execution Cycle", () => {
  it("should maintain correct balances through all stages", async () => {
    // SupplyOrder: 100 notebooks
    // Delivery 1: 40 accepted
    // Delivery 2: 30 delivered, 25 accepted

    const supplyOrder = {
      id: mockSupplyOrderId,
      postWinCase: { userId: mockUserId },
      items: [
        {
          id: "soi-1",
          requestedQuantity: new Decimal(100),
          deliveryItems: [
            {
              id: "di-1",
              deliveredQuantity: new Decimal(40),
              acceptances: [{ acceptedQuantity: new Decimal(40) }],
            },
            {
              id: "di-2",
              deliveredQuantity: new Decimal(30),
              acceptances: [{ acceptedQuantity: new Decimal(25) }],
            },
          ],
        },
      ],
    };

    mockPrisma.supplyOrder.findFirst.mockResolvedValue(supplyOrder);

    const balance = await service.getDeliveryBalance(mockUserId, mockSupplyOrderId);

    // Final state verification
    expect(balance[0].requestedQuantity).toBe(100);
    expect(balance[0].deliveredQuantity).toBe(70); // 40 + 30
    expect(balance[0].acceptedQuantity).toBe(65); // 40 + 25
    expect(balance[0].pendingDelivery).toBe(30); // 100 - 70
    expect(balance[0].pendingAcceptance).toBe(5); // 70 - 65
  });
});
