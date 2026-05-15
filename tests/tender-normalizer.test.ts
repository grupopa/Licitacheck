/**
 * Tests for the Tender Normalizer module.
 */

import { describe, it, expect } from "vitest";
import {
  normalizeDateBR,
  normalizeCurrencyBR,
  normalizeText,
  normalizeObjeto,
  extractDetectedKeywords,
  buildTenderFingerprint,
  removeAccents
} from "@/src/tenders/normalizer";

describe("normalizeDateBR", () => {
  it("parses DD/MM/YYYY format", () => {
    expect(normalizeDateBR("15/05/2026")).toBe("2026-05-15");
  });

  it("parses DD-MM-YYYY format", () => {
    expect(normalizeDateBR("01-12-2025")).toBe("2025-12-01");
  });

  it("parses DD.MM.YYYY format", () => {
    expect(normalizeDateBR("28.02.2026")).toBe("2026-02-28");
  });

  it("parses ISO YYYY-MM-DD format", () => {
    expect(normalizeDateBR("2026-05-15")).toBe("2026-05-15");
  });

  it("handles single-digit day/month", () => {
    expect(normalizeDateBR("5/3/2026")).toBe("2026-03-05");
  });

  it("handles date with time", () => {
    expect(normalizeDateBR("15/05/2026 14:30")).toBe("2026-05-15");
  });

  it("returns null for invalid date", () => {
    expect(normalizeDateBR("32/13/2026")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(normalizeDateBR("")).toBeNull();
  });

  it("returns null for garbage input", () => {
    expect(normalizeDateBR("not a date")).toBeNull();
  });

  it("rejects Feb 30", () => {
    expect(normalizeDateBR("30/02/2026")).toBeNull();
  });
});

describe("normalizeCurrencyBR", () => {
  it("parses R$ 1.234.567,89", () => {
    expect(normalizeCurrencyBR("R$ 1.234.567,89")).toBe(1234567.89);
  });

  it("parses 1234567,89 (no dots)", () => {
    expect(normalizeCurrencyBR("1234567,89")).toBe(1234567.89);
  });

  it("parses simple value 100,50", () => {
    expect(normalizeCurrencyBR("100,50")).toBe(100.5);
  });

  it("parses R$ 500,00", () => {
    expect(normalizeCurrencyBR("R$ 500,00")).toBe(500);
  });

  it("parses integer without decimals", () => {
    expect(normalizeCurrencyBR("1.000")).toBe(1000);
  });

  it("returns null for empty string", () => {
    expect(normalizeCurrencyBR("")).toBeNull();
  });

  it("returns null for garbage", () => {
    expect(normalizeCurrencyBR("abc")).toBeNull();
  });

  it("returns null for negative values", () => {
    expect(normalizeCurrencyBR("-100,00")).toBeNull();
  });
});

describe("normalizeText", () => {
  it("removes accents and lowercases", () => {
    expect(normalizeText("Licitação Pública")).toBe("licitacao publica");
  });

  it("removes special characters", () => {
    expect(normalizeText("Nº 001/2026 - PREGÃO")).toBe("n 001/2026 - pregao");
  });

  it("collapses whitespace", () => {
    expect(normalizeText("  multiple   spaces  ")).toBe("multiple spaces");
  });
});

describe("normalizeObjeto", () => {
  it("removes common procurement prefixes", () => {
    expect(normalizeObjeto("Contratação de serviços de consultoria ambiental")).toBe(
      "servicos de consultoria ambiental"
    );
  });

  it("removes 'aquisição de' prefix", () => {
    expect(normalizeObjeto("Aquisição de equipamentos para mineração")).toBe(
      "equipamentos para mineracao"
    );
  });
});

describe("extractDetectedKeywords", () => {
  const keywords = [
    "licenciamento ambiental",
    "PRAD",
    "outorga de poço",
    "ANM",
    "coleta de lixo"
  ];

  it("detects multiple keywords in text", () => {
    const text = "Contratação de serviços de licenciamento ambiental e elaboração de PRAD";
    const detected = extractDetectedKeywords(text, keywords);
    expect(detected).toContain("licenciamento ambiental");
    expect(detected).toContain("PRAD");
    expect(detected).not.toContain("outorga de poço");
  });

  it("returns empty array when no keywords match", () => {
    const text = "Aquisição de material de escritório";
    const detected = extractDetectedKeywords(text, keywords);
    expect(detected).toHaveLength(0);
  });

  it("is case-insensitive", () => {
    const text = "LICENCIAMENTO AMBIENTAL para mineração";
    const detected = extractDetectedKeywords(text, keywords);
    expect(detected).toContain("licenciamento ambiental");
  });
});

describe("buildTenderFingerprint", () => {
  it("uses PNCP URL as strongest identifier", () => {
    const fp1 = buildTenderFingerprint({ pncpUrl: "https://pncp.gov.br/app/editais/123" });
    const fp2 = buildTenderFingerprint({ pncpUrl: "https://pncp.gov.br/app/editais/123" });
    expect(fp1).toBe(fp2);
  });

  it("different PNCP URLs produce different fingerprints", () => {
    const fp1 = buildTenderFingerprint({ pncpUrl: "https://pncp.gov.br/app/editais/123" });
    const fp2 = buildTenderFingerprint({ pncpUrl: "https://pncp.gov.br/app/editais/456" });
    expect(fp1).not.toBe(fp2);
  });

  it("uses strong key when orgao + modalidade + numero + ano are present", () => {
    const fp1 = buildTenderFingerprint({
      orgao: "Prefeitura de Cuiabá",
      modalidade: "Pregão Eletrônico",
      numero: "001",
      ano: "2026"
    });
    const fp2 = buildTenderFingerprint({
      orgao: "Prefeitura de Cuiabá",
      modalidade: "Pregão Eletrônico",
      numero: "001",
      ano: "2026"
    });
    expect(fp1).toBe(fp2);
  });

  it("same orgao + modalidade + numero + ano from different sources produce same fingerprint", () => {
    const fp1 = buildTenderFingerprint({
      sourceId: "pncp",
      orgao: "Prefeitura de Cuiabá",
      modalidade: "Pregão Eletrônico",
      numero: "001",
      ano: "2026"
    });
    const fp2 = buildTenderFingerprint({
      sourceId: "mt",
      orgao: "Prefeitura de Cuiabá",
      modalidade: "Pregão Eletrônico",
      numero: "001",
      ano: "2026"
    });
    expect(fp1).toBe(fp2);
  });

  it("falls back to objeto-based fingerprint when structured fields are missing", () => {
    const fp = buildTenderFingerprint({
      objeto: "Serviços de licenciamento ambiental",
      dataAbertura: "2026-05-20"
    });
    expect(fp).toHaveLength(32);
  });

  it("fingerprint is always 32 chars", () => {
    const fp = buildTenderFingerprint({ pncpUrl: "https://pncp.gov.br/test" });
    expect(fp).toHaveLength(32);
  });
});
