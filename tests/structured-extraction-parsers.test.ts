import { describe, expect, it } from "vitest";

import { aliasHits } from "@/server/services/structured-extraction/aliases";
import { parseMeEppBoolean } from "@/server/services/structured-extraction/boolean-parser";
import { parsePortugueseDates } from "@/server/services/structured-extraction/date-parser";
import { parseMoneyValues } from "@/server/services/structured-extraction/money-parser";
import { confidenceFromEvidenceScore } from "@/server/services/structured-extraction/scoring";

describe("structured extraction parsers", () => {
  it("parses Portuguese date intervals with times", () => {
    const dates = parsePortugueseDates("de 22/04/2026 às 08:00h até 24/04/2026 às 18:00h");

    expect(dates.map((date) => date.normalized)).toEqual([
      "2026-04-22 08:00",
      "2026-04-24 18:00"
    ]);
  });

  it("parses edital hour notation without explicit minutes", () => {
    const dates = parsePortugueseDates("DATA DA SESSÃO PÚBLICA Dia 09/03/2026 às 09h");

    expect(dates[0]?.normalized).toBe("2026-03-09 09:00");
  });

  it("parses BRL money and simple written amounts", () => {
    expect(parseMoneyValues("Valor total estimado: R$ 25.000,00")[0]?.numeric).toBe(25000);
    expect(parseMoneyValues("valor estimado de vinte e cinco mil reais")[0]?.numeric).toBe(25000);
  });

  it("parses ME/EPP boolean from context", () => {
    expect(parseMeEppBoolean("Participação exclusiva para ME/EPP").value).toBe("sim");
    expect(parseMeEppBoolean("Ampla concorrência, não exclusivo para ME/EPP").value).toBe("não");
  });

  it("matches aliases and converts evidence score to confidence", () => {
    expect(aliasHits("propostas_inicio", "Período de propostas").length).toBeGreaterThan(0);
    expect(confidenceFromEvidenceScore(7)).toBeGreaterThan(0.9);
  });
});
