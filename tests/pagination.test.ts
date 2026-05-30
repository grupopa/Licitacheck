import { describe, it, expect } from "vitest";

function normalizePaginationOptions(options: { page?: number; pageSize?: number }) {
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 50));
  const skip = (page - 1) * pageSize;
  return { page, pageSize, skip };
}

function computeTotalPages(total: number, pageSize: number) {
  return Math.ceil(total / pageSize);
}

describe("Pagination Logic", () => {
  describe("normalizePaginationOptions", () => {
    it("uses defaults when no options provided", () => {
      const result = normalizePaginationOptions({});
      expect(result).toEqual({ page: 1, pageSize: 50, skip: 0 });
    });

    it("clamps page to minimum 1", () => {
      expect(normalizePaginationOptions({ page: 0 }).page).toBe(1);
      expect(normalizePaginationOptions({ page: -5 }).page).toBe(1);
    });

    it("clamps pageSize between 1 and 100", () => {
      expect(normalizePaginationOptions({ pageSize: 0 }).pageSize).toBe(1);
      expect(normalizePaginationOptions({ pageSize: 200 }).pageSize).toBe(100);
      expect(normalizePaginationOptions({ pageSize: 25 }).pageSize).toBe(25);
    });

    it("calculates correct skip", () => {
      expect(normalizePaginationOptions({ page: 1, pageSize: 10 }).skip).toBe(0);
      expect(normalizePaginationOptions({ page: 2, pageSize: 10 }).skip).toBe(10);
      expect(normalizePaginationOptions({ page: 3, pageSize: 20 }).skip).toBe(40);
    });
  });

  describe("computeTotalPages", () => {
    it("computes correct total pages", () => {
      expect(computeTotalPages(100, 50)).toBe(2);
      expect(computeTotalPages(101, 50)).toBe(3);
      expect(computeTotalPages(0, 50)).toBe(0);
      expect(computeTotalPages(1, 50)).toBe(1);
      expect(computeTotalPages(50, 50)).toBe(1);
    });
  });
});
