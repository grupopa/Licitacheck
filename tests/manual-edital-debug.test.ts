import { describe, expect, it } from "vitest";

import {
  buildDecisionTrace,
  buildFieldEvidence,
  detectDebugMismatches
} from "@/server/services/manual-edital-debug/inspection";

describe("manual edital debug inspection helpers", () => {
  it("generates decision trace with missing required field reasons", () => {
    const trace = buildDecisionTrace({
      parsedDocument: {
        fields: {
          main_object: {
            status: "extracted",
            displayValue: "Aquisicao de computadores",
            confidence: 0.9
          },
          session_datetime: {
            status: "missing",
            displayValue: "",
            confidence: 0
          }
        },
        warnings: ["Texto medio"],
        ambiguities: []
      },
      decisionOutput: {
        executiveStatus: "AVALIAR",
        commercialRecommendation: "Revisar data da sessao."
      }
    });

    expect(trace.decision).toBe("AVALIAR");
    expect(trace.reasonCodes).toContain("missing_session_datetime");
    expect(trace.blockingRules.some((rule) => rule.field === "session_datetime")).toBe(true);
    expect(trace.inputCompletenessScore).toBeLessThan(1);
  });

  it("detects extracted to persisted to rendered mismatches", () => {
    const evidence = buildFieldEvidence({
      parsedFields: {
        main_object: {
          status: "extracted",
          displayValue: "Objeto correto",
          sourcePage: 1,
          sourceTextSnippet: "OBJETO: Objeto correto",
          extractionMethod: "regex/context/native",
          confidence: 0.82
        },
        session_datetime: {
          status: "extracted",
          displayValue: "2026-04-17 09:00",
          sourcePage: 1,
          sourceTextSnippet: "Sessao publica 17/04/2026",
          extractionMethod: "date/context",
          confidence: 0.31
        }
      },
      persistedFields: {
        session_datetime: "2026-04-17 09:00"
      },
      renderedValues: {
        main_object: "Não encontrado",
        session_datetime: "2026-04-18 09:00"
      }
    });
    const mismatches = detectDebugMismatches({
      fieldEvidence: evidence,
      decisionTrace: {
        decision: "ANALISAR",
        reasonCodes: [],
        blockingRules: [],
        nonBlockingWarnings: [],
        inputCompletenessScore: 0.5,
        source: "deterministic-decision-engine"
      }
    });

    expect(mismatches.some((item) => item.code === "extracted_not_persisted")).toBe(true);
    expect(mismatches.some((item) => item.code === "rendered_differs_from_extracted")).toBe(true);
    expect(mismatches.some((item) => item.code === "low_confidence_rendered")).toBe(true);
  });
});
