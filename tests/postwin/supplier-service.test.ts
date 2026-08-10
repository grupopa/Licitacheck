import { describe, it, expect, vi, beforeEach } from "vitest";
import { SupplierService } from "@/server/services/postwin/supplier-service";

// Mock prisma
vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    supplier: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    supplierPriceHistory: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from "@/server/infra/database/db";

describe("SupplierService", () => {
  let service: SupplierService;

  beforeEach(() => {
    vi.clearAllMocks();
    // Reset mock implementations
    prisma.supplier.findFirst.mockReset();
    prisma.supplier.findMany.mockReset();
    prisma.supplier.create.mockReset();
    prisma.supplier.update.mockReset();
    prisma.supplier.count.mockReset();
    service = new SupplierService();
  });

  describe("create", () => {
    it("should create supplier with normalized CNPJ", async () => {
      const userId = "user-123";
      const data = {
        legalName: "Acme Corp",
        documentType: "CNPJ" as const,
        documentNumber: "12.345.678/0001-90",
        contactName: "John Doe",
        email: "john@acme.com",
      };

      vi.mocked(prisma.supplier.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.supplier.create).mockResolvedValue({
        id: "supplier-1",
        userId,
        legalName: data.legalName,
        tradeName: null,
        documentType: data.documentType,
        documentNumber: "12345678000190", // Normalized
        contactName: data.contactName,
        email: data.email,
        phone: null,
        website: null,
        address: null,
        city: null,
        state: null,
        postalCode: null,
        notes: null,
        isActive: true,
        typicalLeadTimeDays: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.create(userId, data);

      expect(prisma.supplier.findFirst).toHaveBeenCalledWith({
        where: { userId, documentNumber: "12345678000190" },
      });
      expect(prisma.supplier.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          legalName: data.legalName,
          documentNumber: "12345678000190",
          userId,
        }),
      });
      expect(result.documentNumber).toBe("12345678000190");
    });

    it("should throw FORNECEDOR_DUPLICADO if CNPJ exists", async () => {
      const userId = "user-123";
      const data = {
        legalName: "Acme Corp",
        documentNumber: "12.345.678/0001-90",
      };

      vi.mocked(prisma.supplier.findFirst).mockResolvedValue({
        id: "existing-supplier",
        userId,
        legalName: "Existing Corp",
        documentNumber: "12345678000190",
        tradeName: null,
        documentType: "CNPJ",
        contactName: null,
        email: null,
        phone: null,
        website: null,
        address: null,
        city: null,
        state: null,
        postalCode: null,
        notes: null,
        isActive: true,
        typicalLeadTimeDays: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await expect(service.create(userId, data)).rejects.toThrow("FORNECEDOR_DUPLICADO");
    });

    it("should allow supplier without CNPJ", async () => {
      const userId = "user-123";
      const data = {
        legalName: "Freelancer Services",
        contactName: "Jane Doe",
      };

      vi.mocked(prisma.supplier.create).mockResolvedValue({
        id: "supplier-1",
        userId,
        legalName: data.legalName,
        tradeName: null,
        documentType: null,
        documentNumber: null,
        contactName: data.contactName,
        email: null,
        phone: null,
        website: null,
        address: null,
        city: null,
        state: null,
        postalCode: null,
        notes: null,
        isActive: true,
        typicalLeadTimeDays: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.create(userId, data);

      expect(prisma.supplier.findFirst).not.toHaveBeenCalled();
      expect(result.id).toBe("supplier-1");
    });
  });

  describe("getById", () => {
    it("should return supplier with tenant isolation", async () => {
      const userId = "user-123";
      const supplierId = "supplier-1";

      vi.mocked(prisma.supplier.findFirst).mockResolvedValue({
        id: supplierId,
        userId,
        legalName: "Acme Corp",
        tradeName: null,
        documentType: "CNPJ",
        documentNumber: "12345678000190",
        contactName: null,
        email: null,
        phone: null,
        website: null,
        address: null,
        city: null,
        state: null,
        postalCode: null,
        notes: null,
        isActive: true,
        typicalLeadTimeDays: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.getById(userId, supplierId);

      expect(prisma.supplier.findFirst).toHaveBeenCalledWith({
        where: { id: supplierId, userId },
      });
      expect(result.id).toBe(supplierId);
    });

    it("should throw if supplier not found", async () => {
      vi.mocked(prisma.supplier.findFirst).mockResolvedValue(null);

      await expect(service.getById("user-123", "non-existent")).rejects.toThrow(
        "FORNECEDOR_NAO_ENCONTRADO"
      );
    });

    it("should enforce tenant isolation", async () => {
      const userId = "user-123";
      const otherUserId = "user-456";

      // Mock returns null when userId doesn't match (Prisma would do this in real DB)
      vi.mocked(prisma.supplier.findFirst).mockResolvedValue(null);

      await expect(service.getById(userId, "supplier-1")).rejects.toThrow(
        "FORNECEDOR_NAO_ENCONTRADO"
      );

      // Verify the correct filter was applied
      expect(prisma.supplier.findFirst).toHaveBeenCalledWith({
        where: { id: "supplier-1", userId: "user-123" },
      });
    });
  });

  describe("list", () => {
    it("should list suppliers with pagination", async () => {
      const userId = "user-123";
      const suppliers = [
        { id: "s1", legalName: "Acme", documentNumber: "123", userId },
        { id: "s2", legalName: "Beta", documentNumber: "456", userId },
      ];

      vi.mocked(prisma.supplier.findMany).mockResolvedValue(suppliers as any);
      vi.mocked(prisma.supplier.count).mockResolvedValue(2);

      const result = await service.list(userId, { page: 1, pageSize: 10 });

      expect(result.data).toHaveLength(2);
      expect(result.pagination.total).toBe(2);
      expect(result.pagination.page).toBe(1);
    });

    it("should filter by search term", async () => {
      vi.mocked(prisma.supplier.findMany).mockResolvedValue([]);
      vi.mocked(prisma.supplier.count).mockResolvedValue(0);

      await service.list("user-123", { search: "acme" });

      expect(prisma.supplier.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            OR: expect.arrayContaining([
              { legalName: { contains: "acme", mode: "insensitive" } },
            ]),
          }),
        })
      );
    });

    it("should filter by active status", async () => {
      vi.mocked(prisma.supplier.findMany).mockResolvedValue([]);
      vi.mocked(prisma.supplier.count).mockResolvedValue(0);

      await service.list("user-123", { isActive: true });

      expect(prisma.supplier.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ isActive: true }),
        })
      );
    });
  });

  describe("update", () => {
    it("should update supplier with ownership check", async () => {
      const userId = "user-123";
      const supplierId = "supplier-1";

      vi.mocked(prisma.supplier.findFirst)
        .mockResolvedValueOnce({
          id: supplierId,
          userId,
          legalName: "Acme",
          tradeName: null,
          documentType: null,
          documentNumber: null,
          contactName: null,
          email: null,
          phone: null,
          website: null,
          address: null,
          city: null,
          state: null,
          postalCode: null,
          notes: null,
          isActive: true,
          typicalLeadTimeDays: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .mockResolvedValueOnce(null);

      vi.mocked(prisma.supplier.update).mockResolvedValue({
        id: supplierId,
        userId,
        legalName: "Acme Corp",
        tradeName: "Acme",
        documentType: null,
        documentNumber: null,
        contactName: null,
        email: null,
        phone: null,
        website: null,
        address: null,
        city: null,
        state: null,
        postalCode: null,
        notes: null,
        isActive: true,
        typicalLeadTimeDays: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.update(userId, supplierId, {
        tradeName: "Acme",
      });

      expect(result.tradeName).toBe("Acme");
    });
  });

  describe("deactivate", () => {
    it("should soft delete supplier", async () => {
      const userId = "user-123";
      const supplierId = "supplier-1";

      // Set mock return value for findFirst
      prisma.supplier.findFirst.mockResolvedValue({
        id: supplierId,
        userId,
        legalName: "Acme",
        tradeName: null,
        documentType: null,
        documentNumber: null,
        contactName: null,
        email: null,
        phone: null,
        website: null,
        address: null,
        city: null,
        state: null,
        postalCode: null,
        notes: null,
        isActive: true,
        typicalLeadTimeDays: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      prisma.supplier.update.mockResolvedValue({
        id: supplierId,
        userId,
        legalName: "Acme",
        tradeName: null,
        documentType: null,
        documentNumber: null,
        contactName: null,
        email: null,
        phone: null,
        website: null,
        address: null,
        city: null,
        state: null,
        postalCode: null,
        notes: null,
        isActive: false,
        typicalLeadTimeDays: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const result = await service.deactivate(userId, supplierId);

      expect(prisma.supplier.update).toHaveBeenCalledWith({
        where: { id: supplierId },
        data: { isActive: false },
      });
      expect(result.isActive).toBe(false);
    });
  });
});
