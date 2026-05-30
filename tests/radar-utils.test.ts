import { describe, it, expect } from "vitest";

import {
  delay,
  isRecord,
  withTimeout,
  parsePncpDateTime,
  sanitizeShortText,
  sanitizeLongText,
  parseIntegerLike,
  parseNumberLike,
  parseLooseNumber,
  normalizeTextOrNull,
  toEstimatedCents,
  parseNumeroControlePncp,
  buildPncpOpportunityUrl,
  sanitizePublicStatus,
  formatPncpDate,
  escapeSqlLikePattern,
  isPrivateIp
} from "@/server/services/radar/radar-utils";

describe("radar-utils", () => {
  describe("delay", () => {
    it("resolves after specified ms", async () => {
      const start = Date.now();
      await delay(50);
      expect(Date.now() - start).toBeGreaterThanOrEqual(40);
    });
  });

  describe("isRecord", () => {
    it("returns true for plain objects", () => {
      expect(isRecord({})).toBe(true);
      expect(isRecord({ a: 1 })).toBe(true);
    });

    it("returns false for non-objects", () => {
      expect(isRecord(null)).toBe(false);
      expect(isRecord(undefined)).toBe(false);
      expect(isRecord("string")).toBe(false);
      expect(isRecord(42)).toBe(false);
      expect(isRecord([])).toBe(true);
    });
  });

  describe("withTimeout", () => {
    it("resolves if promise completes before timeout", async () => {
      const result = await withTimeout(Promise.resolve("ok"), 1000);
      expect(result).toBe("ok");
    });

    it("rejects if promise exceeds timeout", async () => {
      const slow = new Promise((resolve) => setTimeout(resolve, 500));
      await expect(withTimeout(slow, 50)).rejects.toThrow("Timeout");
    });
  });

  describe("parsePncpDateTime", () => {
    it("parses valid ISO date", () => {
      const result = parsePncpDateTime("2024-03-15T10:30:00Z");
      expect(result).toBeInstanceOf(Date);
      expect(result!.getFullYear()).toBe(2024);
    });

    it("returns null for invalid input", () => {
      expect(parsePncpDateTime(null)).toBeNull();
      expect(parsePncpDateTime("")).toBeNull();
      expect(parsePncpDateTime("not-a-date")).toBeNull();
    });
  });

  describe("sanitizeShortText", () => {
    it("trims and returns text", () => {
      expect(sanitizeShortText("  hello  ")).toBe("hello");
    });

    it("returns null for empty/null", () => {
      expect(sanitizeShortText(null)).toBeNull();
      expect(sanitizeShortText("")).toBeNull();
      expect(sanitizeShortText("   ")).toBeNull();
    });

    it("truncates at maxLen", () => {
      const long = "a".repeat(400);
      expect(sanitizeShortText(long)!.length).toBe(300);
    });
  });

  describe("sanitizeLongText", () => {
    it("truncates at 4000 by default", () => {
      const long = "x".repeat(5000);
      expect(sanitizeLongText(long)!.length).toBe(4000);
    });
  });

  describe("parseIntegerLike", () => {
    it("parses numbers", () => {
      expect(parseIntegerLike(42)).toBe(42);
      expect(parseIntegerLike(3.7)).toBe(4);
      expect(parseIntegerLike("10")).toBe(10);
    });

    it("returns null for invalid", () => {
      expect(parseIntegerLike(null)).toBeNull();
      expect(parseIntegerLike("abc")).toBeNull();
      expect(parseIntegerLike(Infinity)).toBeNull();
    });
  });

  describe("parseNumberLike", () => {
    it("parses floats", () => {
      expect(parseNumberLike(3.14)).toBe(3.14);
      expect(parseNumberLike("2.5")).toBe(2.5);
    });

    it("returns null for invalid", () => {
      expect(parseNumberLike(null)).toBeNull();
      expect(parseNumberLike(NaN)).toBeNull();
    });
  });

  describe("parseLooseNumber", () => {
    it("parses Brazilian number format", () => {
      expect(parseLooseNumber("1.234,56")).toBe(1234.56);
      expect(parseLooseNumber("100,00")).toBe(100);
    });

    it("returns null for invalid", () => {
      expect(parseLooseNumber(null)).toBeNull();
      expect(parseLooseNumber("abc")).toBeNull();
    });
  });

  describe("normalizeTextOrNull", () => {
    it("trims and returns", () => {
      expect(normalizeTextOrNull("  hi  ")).toBe("hi");
    });

    it("returns null for empty, converts number to string", () => {
      expect(normalizeTextOrNull("")).toBeNull();
      expect(normalizeTextOrNull(42 as unknown)).toBe("42");
      expect(normalizeTextOrNull(false as unknown)).toBe("false");
    });
  });

  describe("toEstimatedCents", () => {
    it("converts to cents", () => {
      expect(toEstimatedCents(10.5)).toBe(1050);
      expect(toEstimatedCents(0)).toBe(0);
    });

    it("returns null for invalid", () => {
      expect(toEstimatedCents(null)).toBeNull();
      expect(toEstimatedCents(undefined)).toBeNull();
    });
  });

  describe("parseNumeroControlePncp", () => {
    it("parses valid control number", () => {
      const result = parseNumeroControlePncp("12345678901234-1-000001");
      expect(result).toEqual({ cnpj: "12345678901234", ano: "1", sequencial: "000001" });
    });

    it("returns null for invalid format", () => {
      expect(parseNumeroControlePncp("invalid")).toBeNull();
      expect(parseNumeroControlePncp("123-abc-456")).toBeNull();
    });
  });

  describe("buildPncpOpportunityUrl", () => {
    it("builds correct URL", () => {
      const url = buildPncpOpportunityUrl("12345678901234-2024-000001");
      expect(url).toBe("https://pncp.gov.br/app/editais/12345678901234/2024/000001");
    });

    it("returns fallback for invalid control", () => {
      expect(buildPncpOpportunityUrl("invalid")).toBe("https://pncp.gov.br/app/editais");
    });
  });

  describe("sanitizePublicStatus", () => {
    it("normalizes PNCP status", () => {
      expect(sanitizePublicStatus("Publicado no PNCP")).toBe("Divulgada em base oficial");
    });

    it("returns null for empty", () => {
      expect(sanitizePublicStatus(undefined)).toBeNull();
      expect(sanitizePublicStatus("")).toBeNull();
    });

    it("passes through non-PNCP status", () => {
      expect(sanitizePublicStatus("Em andamento")).toBe("Em andamento");
    });
  });

  describe("formatPncpDate", () => {
    it("formats date as YYYYMMDD", () => {
      expect(formatPncpDate(new Date(2024, 2, 5))).toBe("20240305");
    });
  });

  describe("escapeSqlLikePattern", () => {
    it("escapes special characters", () => {
      expect(escapeSqlLikePattern("100%")).toBe("100\\%");
      expect(escapeSqlLikePattern("a_b")).toBe("a\\_b");
    });
  });

  describe("isPrivateIp", () => {
    it("detects private IPs", () => {
      expect(isPrivateIp("10.0.0.1")).toBe(true);
      expect(isPrivateIp("172.16.0.1")).toBe(true);
      expect(isPrivateIp("192.168.1.1")).toBe(true);
      expect(isPrivateIp("127.0.0.1")).toBe(true);
      expect(isPrivateIp("::1")).toBe(true);
    });

    it("rejects public IPs", () => {
      expect(isPrivateIp("8.8.8.8")).toBe(false);
      expect(isPrivateIp("200.100.50.1")).toBe(false);
    });
  });
});
