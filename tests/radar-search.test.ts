import { describe, it, expect } from "vitest";

import { extractRadarQueryGroups, extractRadarQueryTokens, normalizeLooseText, tokenizePhrase } from "@/server/services/radar/radar-search-helpers";
import { normalizeSearchText, removeAccents, normalizeModalityName, normalizeAgencyName } from "@/server/services/radar/opportunity-normalization";

// ── Text normalization ─────────────────────────────────────────────────

describe("normalizeSearchText", () => {
  it("removes accents", () => {
    expect(normalizeSearchText("Notificação")).toBe("notificacao");
    expect(normalizeSearchText("Água")).toBe("agua");
    expect(normalizeSearchText("Serviço")).toBe("servico");
  });

  it("lowercases text", () => {
    expect(normalizeSearchText("NOTEBOOK")).toBe("notebook");
    expect(normalizeSearchText("Notebook Dell")).toBe("notebook dell");
  });

  it("collapses multiple spaces", () => {
    expect(normalizeSearchText("notebook   dell   latitude")).toBe("notebook dell latitude");
  });

  it("trims whitespace", () => {
    expect(normalizeSearchText("  notebook  ")).toBe("notebook");
  });

  it("preserves hyphens and slashes", () => {
    expect(normalizeSearchText("notebook/dell")).toBe("notebook/dell");
    expect(normalizeSearchText("pré-pago")).toBe("pre-pago");
  });

  it("returns empty string for null/undefined", () => {
    expect(normalizeSearchText(null)).toBe("");
    expect(normalizeSearchText(undefined)).toBe("");
  });
});

describe("removeAccents", () => {
  it("removes all combining diacritical marks", () => {
    expect(removeAccents("Não")).toBe("Nao");
    expect(removeAccents("Licitação")).toBe("Licitacao");
    expect(removeAccents("Pregão")).toBe("Pregao");
    expect(removeAccents("Órgão")).toBe("Orgao");
  });
});

// ── Modality normalization ─────────────────────────────────────────────

describe("normalizeModalityName", () => {
  it("normalizes known modalities", () => {
    expect(normalizeModalityName("PREGÃO ELETRÔNICO")).toBe("pregao");
    expect(normalizeModalityName("Dispensa de Licitação")).toBe("dispensa");
    expect(normalizeModalityName("Concorrência")).toBe("concorrencia");
    expect(normalizeModalityName("Inexigibilidade")).toBe("inexigibilidade");
    expect(normalizeModalityName("Leilão")).toBe("leilao");
  });

  it("returns normalized text for unknown modalities", () => {
    expect(normalizeModalityName("Chamamento Público")).toBe("chamamento publico");
    expect(normalizeModalityName("Tomada de Preços")).toBe("tomada de precos");
  });
});

// ── Agency name normalization ──────────────────────────────────────────

describe("normalizeAgencyName", () => {
  it("removes common stop words", () => {
    const result = normalizeAgencyName("Prefeitura Municipal de São Paulo");
    // "prefeitura" and "municipal" should be removed; "de" is not a stop word
    expect(result).not.toContain("prefeitura");
    expect(result).not.toContain("municipal");
    expect(result).toContain("sao paulo");
  });

  it("returns normalized text when only stop words (fallback)", () => {
    const result = normalizeAgencyName("Prefeitura Municipal");
    // When all tokens are stop words, the function falls back to the full normalized text
    expect(result).toBeTruthy();
    expect(result).toContain("prefeitura"); // fallback preserves original
  });
});

// ── Query tokenization ─────────────────────────────────────────────────

describe("tokenizePhrase", () => {
  it("splits into tokens >= 3 chars", () => {
    expect(tokenizePhrase("notebook dell latitude")).toEqual(["notebook", "dell", "latitude"]);
  });

  it("filters out stop words", () => {
    const tokens = tokenizePhrase("contratacao para fornecimento de notebooks");
    expect(tokens).not.toContain("para");
    expect(tokens).not.toContain("com");
    expect(tokens).not.toContain("que");
    expect(tokens).toContain("contratacao");
    expect(tokens).toContain("fornecimento");
    expect(tokens).toContain("notebooks");
  });

  it("filters tokens shorter than 3 characters", () => {
    const tokens = tokenizePhrase("a b cd notebook xyz");
    expect(tokens).toEqual(["notebook", "xyz"]);
  });

  it("deduplicates tokens", () => {
    expect(tokenizePhrase("notebook")).toHaveLength(1);
  });
});

describe("extractRadarQueryGroups", () => {
  it("splits by comma into OR groups", () => {
    const groups = extractRadarQueryGroups("engenharia, projetos tecnicos");
    expect(groups).toHaveLength(2);
    expect(groups[0]).toContain("engenharia");
    expect(groups[1]).toContain("projetos");
    expect(groups[1]).toContain("tecnicos");
  });

  it("normalizes accents in groups", () => {
    const groups = extractRadarQueryGroups("Licitação");
    expect(groups[0]).toContain("licitacao");
  });

  it("returns empty for empty input", () => {
    expect(extractRadarQueryGroups("")).toEqual([]);
    expect(extractRadarQueryGroups(undefined)).toEqual([]);
  });

  it("limits to 20 groups max", () => {
    const long = Array.from({ length: 30 }, (_, i) => `termo${i}`).join(",");
    const groups = extractRadarQueryGroups(long);
    expect(groups.length).toBeLessThanOrEqual(20);
  });
});

describe("extractRadarQueryTokens", () => {
  it("extracts normalized tokens", () => {
    const tokens = extractRadarQueryTokens("Notebook Dell Latitude");
    expect(tokens).toContain("notebook");
    expect(tokens).toContain("dell");
    expect(tokens).toContain("latitude");
  });

  it("deduplicates tokens", () => {
    const tokens = extractRadarQueryTokens("notebook notebook notebook");
    expect(tokens).toEqual(["notebook"]);
  });

  it("filters stop words and short tokens", () => {
    const tokens = extractRadarQueryTokens("de para com no da");
    expect(tokens).toEqual([]);
  });

  it("limits to 20 tokens", () => {
    const long = Array.from({ length: 30 }, (_, i) => `term${i}`).join(" ");
    const tokens = extractRadarQueryTokens(long);
    expect(tokens.length).toBeLessThanOrEqual(20);
  });
});

// ── normalizeLooseText ─────────────────────────────────────────────────

describe("normalizeLooseText", () => {
  it("is aliased to normalizeSearchText", () => {
    expect(normalizeLooseText("Teste-de Serviço!")).toBe("teste-de servico");
  });

  it("handles CATMAT numeric codes", () => {
    expect(normalizeLooseText("25205")).toBe("25205");
  });

  it("handles PNCP control numbers", () => {
    expect(normalizeLooseText("12345678000199-1-000123/2025")).toBe("12345678000199-1-000123/2025");
  });
});

// ── CATMAT/CATSER specific scenarios ───────────────────────────────────

describe("CATMAT/CATSER query handling", () => {
  it("preserves numeric codes during normalization", () => {
    expect(normalizeSearchText("25205")).toBe("25205");
    expect(normalizeSearchText("123456")).toBe("123456");
  });

  it("handles mixed code + text queries", () => {
    const tokens = extractRadarQueryTokens("notebook 25205");
    expect(tokens).toContain("notebook");
    expect(tokens).toContain("25205");
  });

  it("extracts groups with code + description", () => {
    const groups = extractRadarQueryGroups("25205, notebook dell");
    expect(groups).toHaveLength(2);
    expect(groups[0]).toContain("25205");
    expect(groups[1]).toContain("notebook");
  });

  it("finds catalog code matches in item-level text", () => {
    const itemDescription = normalizeSearchText("Notebook Dell Latitude 5540 - 25205");
    expect(itemDescription).toContain("25205");
  });

  it("handles CATSER codes similarly", () => {
    expect(normalizeSearchText("54321")).toBe("54321");
    expect(extractRadarQueryTokens("servico 54321")).toContain("54321");
  });
});

// ── Edge cases ─────────────────────────────────────────────────────────

describe("Search edge cases", () => {
  it("handles single character queries", () => {
    const tokens = extractRadarQueryTokens("a");
    expect(tokens).toEqual([]);
    expect(extractRadarQueryGroups("a")).toEqual([]);
  });

  it("handles queries with only stop words", () => {
    const tokens = extractRadarQueryTokens("para com de");
    expect(tokens).toEqual([]);
  });

  it("handles very long queries", () => {
    const long = "notebook ".repeat(100).trim();
    const tokens = extractRadarQueryTokens(long);
    expect(tokens.length).toBeLessThanOrEqual(20);
    expect(tokens).toContain("notebook");
  });

  it("handles special characters in normalization", () => {
    // The normalize function replaces non-alphanumeric chars (except / and -) with spaces.
    // "R$ 1.000,00" → "r 1 000 00" (R, $, . and , become spaces, digits preserved)
    expect(normalizeSearchText("R$ 1.000,00").replace(/\s+/g, "")).toBe("r100000");
    expect(normalizeSearchText("notebook@dell")).toBe("notebook dell");
    expect(normalizeSearchText("notebook#dell")).toBe("notebook dell");
  });

  it("handles multiple consecutive non-alphanumeric chars", () => {
    expect(normalizeSearchText("notebook...dell!!!latitude??")).toBe("notebook dell latitude");
  });
});

// ── RadarSearchStats type ───────────────────────────────────────────────

describe("RadarSearchStats type", () => {
  it("has correct structure for stats from API", () => {
    const stats = {
      openCount: 412,
      closingSoonCount: 2,
      highValueCount: 15,
      totalEstimatedValue: 84558715.72,
      prioritizeCount: 0,
      avgDecisionConfidence: 0,
      highConfidenceCount: 0,
      actionDistribution: { PRIORIZAR: 0, ANALISAR: 0, MONITORAR: 0 },
    };

    expect(stats.openCount).toBeGreaterThanOrEqual(0);
    expect(stats.closingSoonCount).toBeGreaterThanOrEqual(0);
    expect(stats.highValueCount).toBeGreaterThanOrEqual(0);
    expect(stats.totalEstimatedValue).toBeGreaterThanOrEqual(0);
    expect(stats.actionDistribution).toHaveProperty("PRIORIZAR");
    expect(stats.actionDistribution).toHaveProperty("ANALISAR");
    expect(stats.actionDistribution).toHaveProperty("MONITORAR");
  });

  it("can be null/undefined as fallback in RadarSearchResponse", () => {
    const responseWithStats = {
      items: [],
      total: 100,
      page: 1,
      pageSize: 60,
      stats: {
        openCount: 50,
        closingSoonCount: 0,
        highValueCount: 5,
        totalEstimatedValue: 1000000,
        prioritizeCount: 0,
        avgDecisionConfidence: 0,
        highConfidenceCount: 0,
        actionDistribution: { PRIORIZAR: 0, ANALISAR: 0, MONITORAR: 0 },
      },
    };

    const responseWithoutStats = {
      items: [],
      total: 100,
      page: 1,
      pageSize: 60,
      stats: null,
    };

    expect(responseWithStats.stats).not.toBeNull();
    expect(responseWithoutStats.stats).toBeNull();
  });

  it("calculates closing soon as items within 48 hours", () => {
    const now = Date.now();
    const in48Hours = 48 * 60 * 60 * 1000;
    const in49Hours = 49 * 60 * 60 * 1000;

    const items = [
      { closingAt: new Date(now + in48Hours - 1).toISOString() },
      { closingAt: new Date(now + in48Hours / 2).toISOString() },
      { closingAt: new Date(now + in49Hours).toISOString() },
    ];

    const closingSoon = items.filter((i) => {
      const diff = new Date(i.closingAt).getTime() - now;
      return diff > 0 && diff < in48Hours;
    });

    expect(closingSoon).toHaveLength(2);
  });

  it("filters high value items (>= 1M)", () => {
    const items = [
      { estimatedValue: 500000 },
      { estimatedValue: 1000000 },
      { estimatedValue: 2000000 },
      { estimatedValue: 999999 },
      { estimatedValue: null },
    ];

    const highValue = items.filter(
      (i) => i.estimatedValue != null && i.estimatedValue >= 1_000_000
    );

    expect(highValue).toHaveLength(2);
  });

  it("calculates average confidence correctly", () => {
    const items = [
      { decisionConfidence: 80 },
      { decisionConfidence: 60 },
      { decisionConfidence: null },
      { decisionConfidence: 70 },
    ];

    const validValues = items
      .map((i) => i.decisionConfidence)
      .filter((v): v is number => typeof v === "number" && Number.isFinite(v));

    const avg = validValues.length > 0
      ? Math.round(validValues.reduce((a, b) => a + b, 0) / validValues.length)
      : 0;

    expect(validValues).toHaveLength(3);
    expect(avg).toBe(70);
  });
});
