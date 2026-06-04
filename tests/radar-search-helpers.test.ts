import { describe, expect, it } from "vitest";

import { extractPncpReference } from "@/server/services/radar/radar-search-helpers";

describe("radar-search-helpers", () => {
  describe("extractPncpReference", () => {
    it("extracts references from PNCP editais URLs", () => {
      expect(extractPncpReference("https://pncp.gov.br/app/editais/12345678000190/2025/123")).toEqual({
        cnpj: "12345678000190",
        ano: 2025,
        sequencial: 123
      });
    });

    it("extracts references from PNCP compras URLs with formatted CNPJ", () => {
      expect(extractPncpReference("https://pncp.gov.br/app/compras/12.345.678/0001-90/2025/123")).toEqual({
        cnpj: "12345678000190",
        ano: 2025,
        sequencial: 123
      });
    });

    it("extracts references from PNCP control numbers", () => {
      expect(extractPncpReference("12345678000190-1-123/2025")).toEqual({
        cnpj: "12345678000190",
        ano: 2025,
        sequencial: 123
      });
    });

    it("returns null for invalid references", () => {
      expect(extractPncpReference("pregao material hospitalar")).toBeNull();
      expect(extractPncpReference("12345678000190-1-0/2025")).toBeNull();
      expect(extractPncpReference("12345678000190/1800/123")).toBeNull();
    });
  });
});
