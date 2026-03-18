import { describe, expect, it } from "vitest";

import { parseReportSnapshot, readAiInsightFromSnapshot } from "@/lib/report-snapshot";

describe("report snapshot helpers", () => {
  it("reads AI insight from a persisted report snapshot", () => {
    const snapshot = {
      summary: "Resumo determinístico.",
      statusCounts: {
        COMPLIANT: 2,
        PARTIALLY_COMPLIANT: 1,
        NON_COMPLIANT: 1,
        MANUAL_REVIEW: 3
      },
      criticalFindings: ["Achado 1"],
      missingDocuments: ["FGTS"],
      manualReviewItems: ["Atestado técnico"],
      expiredItems: [],
      aiInsight: {
        provider: "ollama" as const,
        model: "qwen2.5:7b",
        generatedAt: "2026-03-18T18:00:00.000Z",
        executiveSummary: "Resumo assistido.",
        criticalFindings: ["Ponto 1"],
        manualReviewFocus: ["Ponto 2"],
        appealSupportPoints: ["Ponto 3"],
        nextSteps: ["Ponto 4"],
        cautionNote: "Saída assistiva."
      }
    };

    const parsed = parseReportSnapshot(snapshot);

    expect(parsed?.summary).toBe("Resumo determinístico.");
    expect(readAiInsightFromSnapshot(snapshot)?.executiveSummary).toBe(
      "Resumo assistido."
    );
  });

  it("returns null for invalid snapshots", () => {
    expect(parseReportSnapshot({ foo: "bar" })).toBeNull();
    expect(readAiInsightFromSnapshot({ foo: "bar" })).toBeNull();
  });
});
