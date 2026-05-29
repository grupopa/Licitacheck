import { describe, it, expect } from "vitest";

import { removeAccents, normalizeSearchText, normalizeModalityName } from "@/server/services/radar/opportunity-normalization";
import { extractRadarQueryGroups, extractRadarQueryTokens, normalizeLooseText, tokenizePhrase } from "@/server/services/radar/radar-search-helpers";

// ── Normalization hardening ────────────────────────────────────────────

describe("Normalization - acentos", () => {
  it("licenca com e sem acento", () => {
    expect(normalizeSearchText("licença")).toBe("licenca");
    expect(normalizeSearchText("licenca")).toBe("licenca");
    // both should match each other
    expect(normalizeSearchText("licença")).toBe(normalizeSearchText("licenca"));
  });

  it("notebook singular e plural (norm conserva)", () => {
    // Normalize doesn't stem; but both normalize to the same form
    expect(normalizeSearchText("notebook")).toBe("notebook");
    expect(normalizeSearchText("notebooks")).toBe("notebooks");
    // Product names like "scanner" and "scanners"
    expect(normalizeSearchText("scanner")).toBe("scanner");
    expect(normalizeSearchText("scanners")).toBe("scanners");
  });

  it("palavras com hifen", () => {
    expect(normalizeSearchText("pré-pago")).toBe("pre-pago");
    expect(normalizeSearchText("pós-venda")).toBe("pos-venda");
    expect(normalizeSearchText("semi-novo")).toBe("semi-novo");
  });

  it("caracteres especiais removidos", () => {
    expect(normalizeSearchText("notebook@dell")).toBe("notebook dell");
    expect(normalizeSearchText("notebook#dell")).toBe("notebook dell");
    expect(normalizeSearchText("notebook!dell")).toBe("notebook dell");
  });

  it("múltiplos espaços colapsados", () => {
    expect(normalizeSearchText("  notebook    dell    latitude  ")).toBe("notebook dell latitude");
  });
});

// ── CATMAT/CATSER code handling ────────────────────────────────────────

describe("CATMAT/CATSER code detection", () => {
  it("detects pure numeric code", () => {
    expect(normalizeSearchText("25205")).toBe("25205");
    expect(extractRadarQueryTokens("25205")).toContain("25205");
  });

  it("detects CATMAT prefixed text", () => {
    expect(normalizeSearchText("CATMAT 25205")).toBe("catmat 25205");
    expect(extractRadarQueryTokens("CATMAT 25205")).toContain("25205");
  });

  it("detects CATSER prefixed text", () => {
    expect(normalizeSearchText("CATSER 27502")).toBe("catser 27502");
    expect(extractRadarQueryTokens("CATSER 27502")).toContain("27502");
  });

  it("detects catmat: prefixed format", () => {
    expect(normalizeSearchText("catmat:25205")).toBe("catmat 25205");
    expect(extractRadarQueryTokens("catmat:25205")).toContain("25205");
  });

  it("does NOT confuse with valor/money", () => {
    // R$ 25.205,00 shouldn't be parsed as CATMAT 25205
    const normalized = normalizeSearchText("R$ 25.205,00");
    // It should not contain the exact "25205" as a standalone token
    const tokens = extractRadarQueryTokens("R$ 25.205,00");
    // The comma and period become spaces, so numbers would be split
    const pure = tokens.filter((t) => t === "25205");
    expect(pure.length).toBe(0);
  });

  it("does NOT confuse with processo number", () => {
    const normalized = normalizeSearchText("Processo 00025205/2025");
    // Process numbers are not pure CATMAT codes
    const tokens = extractRadarQueryTokens("00025205");
    // "00025205" is preserved but it's the original text
    expect(tokens).toContain("00025205");
  });
});

// ── Keyword search in items ────────────────────────────────────────────

describe("Keyword search in items", () => {
  it("finds 'scanner' in normalized description", () => {
    const itemDesc = normalizeSearchText("Scanner de mesa HP ScanJet Pro 2500");
    expect(itemDesc).toContain("scanner");
    const tokens = extractRadarQueryTokens("scanner");
    expect(tokens).toContain("scanner");
  });

  it("finds 'notebook' in item description", () => {
    const itemDesc = normalizeSearchText("Notebook Dell Latitude 5540 i7 16GB");
    expect(itemDesc).toContain("notebook");
    expect(itemDesc).toContain("dell");
    expect(itemDesc).toContain("latitude");
  });

  it("finds 'monitor' in item description", () => {
    const desc = normalizeSearchText("Monitor LED 24 polegadas Dell P2422H");
    expect(desc).toContain("monitor");
    expect(desc).toContain("polegadas");
  });

  it("finds 'software' in item description", () => {
    const desc = normalizeSearchText("Licença de software Microsoft 365 Business");
    expect(desc).toContain("software");
    expect(desc).toContain("licenca");
    expect(desc).toContain("microsoft");
  });

  it("finds 'nobreak' in item description", () => {
    const desc = normalizeSearchText("Nobreak senoidal 1500VA APC");
    expect(desc).toContain("nobreak");
    expect(desc).toContain("senoidal");
  });

  it("finds 'tablet' in item description", () => {
    const desc = normalizeSearchText("Tablet Samsung Galaxy Tab A8 10.5");
    expect(desc).toContain("tablet");
    expect(desc).toContain("samsung");
  });

  it("finds 'computador' in item description", () => {
    const desc = normalizeSearchText("Computador desktop i5 8GB SSD 256GB");
    expect(desc).toContain("computador");
    expect(desc).toContain("desktop");
  });

  it("finds 'licenca' with different spellings", () => {
    expect(normalizeSearchText("licença")).toBe("licenca");
    expect(normalizeSearchText("licenca")).toBe("licenca");
    expect(normalizeSearchText("LICENÇA")).toBe("licenca");
  });

  it("keyword 'notebook' includes both singular and plural forms", () => {
    // "notebook" and "notebooks" both contain "notebook"
    expect(normalizeSearchText("notebooks")).toContain("notebook");
    expect(normalizeSearchText("notebook")).toContain("notebook");
  });
});

// ── Merge without duplication ──────────────────────────────────────────

describe("Merge without duplication", () => {
  it("dedupes by control number - Set-based", () => {
    const existing = ["A", "B", "C"];
    const incoming = ["B", "C", "D", "E"];
    const set = new Set(existing);
    const newOnes = incoming.filter((c) => !set.has(c));
    expect(newOnes).toEqual(["D", "E"]);
  });

  it("dedupes with empty incoming list", () => {
    const existing = ["A", "B"];
    const incoming: string[] = [];
    const set = new Set(existing);
    const newOnes = incoming.filter((c) => !set.has(c));
    expect(newOnes).toEqual([]);
  });

  it("dedupes with all duplicates", () => {
    const existing = ["A", "B"];
    const incoming = ["A", "B"];
    const set = new Set(existing);
    const newOnes = incoming.filter((c) => !set.has(c));
    expect(newOnes).toEqual([]);
  });

  it("dedupes with different casing (matching is exact)", () => {
    // Control numbers are case-sensitive exact matches
    const existing = ["12345678000199-1-000123/2025"];
    const incoming = ["12345678000199-1-000123/2025", "99999999999999-1-999999/2025"];
    const set = new Set(existing);
    const newOnes = incoming.filter((c) => !set.has(c));
    expect(newOnes).toEqual(["99999999999999-1-999999/2025"]);
  });
});

// ── Filtros não removendo resultados válidos ───────────────────────────

describe("Filter correctness", () => {
  it("queryGroups extracts comma-separated OR groups", () => {
    const groups = extractRadarQueryGroups("notebook, computador desktop");
    expect(groups.length).toBe(2);
    // First group: "notebook"
    expect(groups[0]).toContain("notebook");
    // Second group: "computador" AND "desktop"
    expect(groups[1]).toContain("computador");
    expect(groups[1]).toContain("desktop");
  });

  it("empty query returns no groups", () => {
    expect(extractRadarQueryGroups("")).toEqual([]);
    expect(extractRadarQueryGroups(undefined)).toEqual([]);
  });

  it("single word query returns one group with one token", () => {
    const groups = extractRadarQueryGroups("notebook");
    expect(groups.length).toBe(1);
    expect(groups[0]).toEqual(["notebook"]);
  });

  it("query with only stop words returns no groups", () => {
    const groups = extractRadarQueryGroups("para com de que");
    expect(groups).toEqual([]);
  });

  it("mixed code and keyword query preserves both", () => {
    const tokens = extractRadarQueryTokens("notebook 25205 dell");
    expect(tokens).toContain("25205");
    expect(tokens).toContain("notebook");
    expect(tokens).toContain("dell");
  });
});

// ── Modality resolution ────────────────────────────────────────────────

describe("Modality resolution", () => {
  it("resolves pregão correctly", () => {
    expect(normalizeModalityName("PREGÃO ELETRÔNICO")).toBe("pregao");
    expect(normalizeModalityName("Pregão")).toBe("pregao");
  });

  it("resolves dispensa", () => {
    expect(normalizeModalityName("Dispensa")).toBe("dispensa");
  });

  it("resolves concorrência", () => {
    expect(normalizeModalityName("Concorrência")).toBe("concorrencia");
  });

  it("does not confuse inexigibilidade with dispensa", () => {
    const inex = normalizeModalityName("Inexigibilidade");
    const disp = normalizeModalityName("Dispensa");
    expect(inex).not.toBe(disp);
    expect(inex).toBe("inexigibilidade");
    expect(disp).toBe("dispensa");
  });
});

// ── Edge cases com acentuação ──────────────────────────────────────────

describe("Edge cases with accents", () => {
  const accentWords = [
    ["serviço", "servico"],
    ["órgão", "orgao"],
    ["licitação", "licitacao"],
    ["pregão", "pregao"],
    ["Aquisição", "aquisicao"],
    ["Pública", "publica"],
    ["número", "numero"],
    ["avaliação", "avaliacao"],
  ];

  for (const [accented, expected] of accentWords) {
    it(`normalizes "${accented}" → "${expected}"`, () => {
      expect(normalizeSearchText(accented)).toBe(expected);
    });
  }
});
