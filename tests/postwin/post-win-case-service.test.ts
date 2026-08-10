import { describe, it, expect, vi, beforeEach } from "vitest";
import { PostWinCaseService } from "@/server/services/postwin/post-win-case-service";

// Mock Prisma
vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    postWinCase: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    analysis: {
      findFirst: vi.fn(),
    },
    instrument: {
      create: vi.fn(),
    },
    executionItem: {
      create: vi.fn(),
    },
    supplyOrder: {
      create: vi.fn(),
    },
    supplyOrderItem: {
      create: vi.fn(),
    },
  },
}));

import { prisma } from "@/server/infra/database/db";

describe("PostWinCaseService", () => {
  let service: PostWinCaseService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new PostWinCaseService();
  });

  describe("createPostWinCase", () => {
    it("should create new PostWinCase when none exists", async () => {
      const mockPostWinCase = {
        id: "pw-123",
        userId: "user-1",
        opportunityId: "opp-123",
        caseName: "Test Case",
        status: "DRAFT",
        createdAt: new Date(),
      };

      vi.mocked(prisma.postWinCase.findUnique).mockResolvedValue(null);
      vi.mocked(prisma.analysis.findFirst).mockResolvedValue({
        caseName: "Test Opportunity",
        agency: "Test Agency",
        pncpControlNumber: "12345",
      });
      vi.mocked(prisma.postWinCase.create).mockResolvedValue(mockPostWinCase as any);
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue({
        ...mockPostWinCase,
        instruments: [],
        executionItems: [],
        supplyOrders: [],
      } as any);

      const result = await service.createPostWinCase({
        userId: "user-1",
        opportunityId: "opp-123",
      });

      expect(result.created).toBe(true);
      expect(prisma.postWinCase.create).toHaveBeenCalled();
    });

    it("should return existing PostWinCase if already exists (idempotency)", async () => {
      const existing = {
        id: "pw-123",
        userId: "user-1",
        opportunityId: "opp-123",
        caseName: "Existing Case",
        status: "DRAFT",
        instruments: [],
        executionItems: [],
        supplyOrders: [],
      };

      vi.mocked(prisma.postWinCase.findUnique).mockResolvedValue(existing as any);
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue(existing as any);

      const result = await service.createPostWinCase({
        userId: "user-1",
        opportunityId: "opp-123",
      });

      expect(result.created).toBe(false);
      expect(prisma.postWinCase.create).not.toHaveBeenCalled();
    });
  });

  describe("getPostWinCase", () => {
    it("should return PostWinCase with relations for owner", async () => {
      const mockCase = {
        id: "pw-123",
        userId: "user-1",
        opportunityId: "opp-123",
        caseName: "Test",
        status: "DRAFT",
        instruments: [{ id: "inst-1", type: "CONTRACT", number: "001", valueCents: 10000, status: "ACTIVE" }],
        executionItems: [{ id: "exec-1", description: "Item 1", awardedQuantity: 10, deliveredQuantity: 5, status: "IN_PROGRESS" }],
        supplyOrders: [{ id: "so-1", orderNumber: "SO-001", status: "ISSUED", items: [] }],
      };

      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue(mockCase as any);

      const result = await service.getPostWinCase("user-1", "pw-123");

      expect(result).not.toBeNull();
      expect(result!.id).toBe("pw-123");
      expect(result!.instruments).toHaveLength(1);
    });

    it("should return null for non-existent PostWinCase", async () => {
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue(null);

      const result = await service.getPostWinCase("user-1", "non-existent");

      expect(result).toBeNull();
    });
  });

  describe("addExecutionItem", () => {
    it("should add execution item to PostWinCase", async () => {
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue({
        id: "pw-123",
        userId: "user-1",
      } as any);

      vi.mocked(prisma.executionItem.create).mockResolvedValue({
        id: "exec-1",
        postWinCaseId: "pw-123",
        description: "Test Item",
        status: "PENDING",
      } as any);

      const result = await service.addExecutionItem("user-1", "pw-123", {
        description: "Test Item",
        awardedQuantity: 100,
      });

      expect(result.id).toBe("exec-1");
      expect(prisma.executionItem.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            postWinCaseId: "pw-123",
            description: "Test Item",
            status: "PENDING",
          }),
        })
      );
    });

    it("should throw if PostWinCase not found", async () => {
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue(null);

      await expect(
        service.addExecutionItem("user-1", "non-existent", {
          description: "Test",
        })
      ).rejects.toThrow("PostWinCase not found");
    });
  });

  describe("addInstrument", () => {
    it("should add instrument to PostWinCase", async () => {
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue({
        id: "pw-123",
        userId: "user-1",
      } as any);

      vi.mocked(prisma.instrument.create).mockResolvedValue({
        id: "inst-1",
        postWinCaseId: "pw-123",
        type: "CONTRACT",
        number: "001/2025",
        status: "DRAFT",
      } as any);

      const result = await service.addInstrument("user-1", "pw-123", {
        type: "CONTRACT",
        number: "001/2025",
        issueDate: new Date(),
        valueCents: 50000,
      });

      expect(result.id).toBe("inst-1");
    });

    it("should throw if PostWinCase not found", async () => {
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue(null);

      await expect(
        service.addInstrument("user-1", "non-existent", {
          type: "CONTRACT",
          number: "001",
          issueDate: new Date(),
        })
      ).rejects.toThrow("PostWinCase not found");
    });
  });

  describe("createSupplyOrder", () => {
    it("should create supply order", async () => {
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue({
        id: "pw-123",
        userId: "user-1",
      } as any);

      vi.mocked(prisma.supplyOrder.create).mockResolvedValue({
        id: "so-1",
        postWinCaseId: "pw-123",
        orderNumber: "SO-001",
        status: "DRAFT",
      } as any);

      const result = await service.createSupplyOrder("user-1", "pw-123", {
        orderNumber: "SO-001",
      });

      expect(result.id).toBe("so-1");
    });
  });

  describe("getExecutionSummary", () => {
    it("should calculate execution summary correctly", async () => {
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue({
        id: "pw-123",
        userId: "user-1",
        caseName: "Test Case",
        status: "ACTIVE",
        executionItems: [
          { awardedQuantity: 100, deliveredQuantity: 50, invoicedQuantity: 25 },
          { awardedQuantity: 200, deliveredQuantity: 100, invoicedQuantity: 50 },
        ],
        supplyOrders: [
          { id: "so-1", items: [{ id: "i1" }, { id: "i2" }] },
          { id: "so-2", items: [{ id: "i3" }] },
        ],
      } as any);

      const result = await service.getExecutionSummary("user-1", "pw-123");

      expect(result).not.toBeNull();
      expect(result!.executionItems.total).toBe(2);
      expect(result!.executionItems.awardedQuantity).toBe(300);
      expect(result!.executionItems.deliveredQuantity).toBe(150);
      expect(result!.executionItems.fulfillmentRate).toBe(50);
      expect(result!.supplyOrders.count).toBe(2);
      expect(result!.supplyOrders.itemsCount).toBe(3);
    });
  });

  describe("tenant isolation", () => {
    it("should only return PostWinCase for owner", async () => {
      vi.mocked(prisma.postWinCase.findFirst).mockResolvedValue(null);

      const result = await service.getPostWinCase("user-2", "pw-123");

      expect(prisma.postWinCase.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "pw-123",
            userId: "user-2",
          }),
        })
      );
    });
  });
});
