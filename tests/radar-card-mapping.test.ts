import { describe, it, expect } from "vitest";
import {
  sanitizeShortText,
  sanitizeLongText,
  normalizePncpPriceRegistration,
  toEstimatedCents
} from "@/server/services/radar/radar-card-mapping";

describe("radar-card-mapping helpers", () => {
  describe("sanitizeShortText", () => {
    it("returns null for null input", () => {
      expect(sanitizeShortText(null, 100)).toBeNull();
    });

    it("returns null for empty string", () => {
      expect(sanitizeShortText("", 100)).toBeNull();
    });

    it("returns null for whitespace-only string", () => {
      expect(sanitizeShortText("   ", 100)).toBeNull();
    });

    it("trims and returns text within limit", () => {
      expect(sanitizeShortText("  hello  ", 100)).toBe("hello");
    });

    it("truncates text exceeding maxLength", () => {
      expect(sanitizeShortText("abcdefgh", 5)).toBe("abcde");
    });
  });

  describe("sanitizeLongText", () => {
    it("returns null for null input", () => {
      expect(sanitizeLongText(null, 100)).toBeNull();
    });

    it("collapses whitespace", () => {
      expect(sanitizeLongText("hello   world\n\tfoo", 100)).toBe("hello world foo");
    });

    it("truncates after collapsing", () => {
      expect(sanitizeLongText("a  b  c  d  e", 5)).toBe("a b c");
    });
  });

  describe("normalizePncpPriceRegistration", () => {
    it("returns true for boolean true", () => {
      expect(normalizePncpPriceRegistration(true)).toBe(true);
    });

    it("returns false for boolean false", () => {
      expect(normalizePncpPriceRegistration(false)).toBe(false);
    });

    it("returns true for 'sim'", () => {
      expect(normalizePncpPriceRegistration("Sim")).toBe(true);
    });

    it("returns false for 'nao'", () => {
      expect(normalizePncpPriceRegistration("Não")).toBe(false);
    });

    it("returns null for non-string non-boolean", () => {
      expect(normalizePncpPriceRegistration(42)).toBeNull();
      expect(normalizePncpPriceRegistration(null)).toBeNull();
      expect(normalizePncpPriceRegistration(undefined)).toBeNull();
    });
  });

  describe("toEstimatedCents", () => {
    it("converts positive number to cents", () => {
      expect(toEstimatedCents(100.5)).toBe(10050);
    });

    it("returns null for zero", () => {
      expect(toEstimatedCents(0)).toBeNull();
    });

    it("returns null for negative", () => {
      expect(toEstimatedCents(-10)).toBeNull();
    });

    it("returns null for non-numeric", () => {
      expect(toEstimatedCents("abc")).toBeNull();
      expect(toEstimatedCents(null)).toBeNull();
    });

    it("parses string numbers", () => {
      expect(toEstimatedCents("250.75")).toBe(25075);
    });
  });
});
