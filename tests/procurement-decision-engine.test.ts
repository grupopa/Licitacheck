import { describe, expect, it } from "vitest";
import type { ExtractedRequirement } from "@prisma/client";

import {
  detectNonStandardHabilitationRequirements,
  evaluateProcurementDecision
} from "@/server/services/decision/procurement-decision-engine";
import type { ParsedDocument, TextDocumentStructure } from "@/server/services/parser/types";

function parsedDocument(input?: Partial<ParsedDocument>): ParsedDocument {
  const structure: TextDocumentStructure = {
    provider: "pdf-parse-text",
    providerRequestId: null,
    rawText: "",
    fullText: "",
    normalizedText: "",
    pages: [],
    quality: {
      textQuality: "HIGH",
      requiresOcr: false,
      characterDensity: 80,
      readableWordPercentage: 0.95,
      brokenEncodingPercentage: 0,
      textLength: 1000,
      pageCount: 1,
      warnings: []
    },
    readingOrder: []
  };

  return {
    documentId: "doc-1",
    provider: "pdf-parse-text",
    providerRequestId: null,
    parsedAt: "2026-04-20T10:00:00.000Z",
    documentStructureVersion: "test",
    textQuality: "HIGH",
    requiresOcr: false,
    fields: {
      main_object: {
        normalizedValue: "Contratacao de servicos de manutencao",
        displayValue: "Contratacao de servicos de manutencao",
        confidence: 0.84,
        sourcePage: 1,
        sourceTextSnippet: "Objeto: Contratacao de servicos de manutencao",
        matchedLabel: "objeto",
        alternatives: [],
        extractionMethod: "test",
        status: "extracted"
      },
      estimated_total_value: {
        normalizedValue: 12_000_000,
        displayValue: "R$ 120.000,00",
        confidence: 0.84,
        sourcePage: 1,
        sourceTextSnippet: "Valor total estimado: R$ 120.000,00",
        matchedLabel: "valor total estimado",
        alternatives: [],
        extractionMethod: "test",
        status: "extracted"
      },
      session_datetime: {
        normalizedValue: "2026-05-20T09:00",
        displayValue: "20/05/2026 09:00",
        confidence: 0.84,
        sourcePage: 1,
        sourceTextSnippet: "Abertura da sessao publica: 20/05/2026 as 09:00",
        matchedLabel: "abertura da sessao",
        alternatives: [],
        extractionMethod: "test",
        status: "extracted"
      }
    },
    items: [],
    requirements: {
      fiscal: [],
      technical: [],
      economic: [],
      legal: [],
      other: []
    },
    warnings: [],
    ambiguities: [],
    audit: {},
    structure,
    ...input
  };
}

describe("procurement decision engine", () => {
  it("returns simple business output without exposing internal terms", () => {
    const decision = evaluateProcurementDecision({
      analysisId: "analysis-1",
      parsedDocument: parsedDocument(),
      requirements: []
    }).output;
    const visibleText = [
      decision.decision,
      decision.summary,
      ...decision.reasons,
      ...decision.alerts,
      ...decision.blockers
    ].join(" ");

    expect(decision.decision).toBe("ENTRAR");
    expect(visibleText).not.toMatch(/score|classifica[cç][aã]o|risk model|match level|modelo/i);
  });

  it("keeps documentation as generic reminders only", () => {
    const decision = evaluateProcurementDecision({
      analysisId: "analysis-2",
      parsedDocument: parsedDocument(),
      requirements: []
    }).output;
    const visibleText = [...decision.alerts, ...decision.blockers].join(" ");

    expect(decision.decision).toBe("ENTRAR");
    expect(visibleText).toContain("Confira a validade dos documentos de habilitação antes de entrar");
    expect(visibleText).not.toMatch(/documento pendente|certid[aã]o vencida|documenta[cç][aã]o incompleta|certid[aã]o pendente|ausente/i);
  });

  it("forces ressalvas when critical data is ambiguous", () => {
    const decision = evaluateProcurementDecision({
      analysisId: "analysis-3",
      parsedDocument: parsedDocument({
        ambiguities: [
          {
            field: "session_datetime",
            reason: "datas conflitantes",
            candidates: []
          }
        ]
      }),
      requirements: []
    }).output;

    expect(decision.decision).toBe("ENTRAR COM RESSALVAS");
  });

  it("detects non-standard habilitacao without assuming company status", () => {
    const requirements: ExtractedRequirement[] = [
      {
        id: "req-1",
        analysisId: "analysis-4",
        category: "QUALIFICACAO_TECNICA",
        status: "DETECTED",
        title: "Qualificacao tecnica",
        description: "Registro no CREA e responsavel tecnico obrigatorio para execucao.",
        sourceSection: null,
        sourceExcerpt: "Registro no CREA e responsavel tecnico obrigatorio para execucao.",
        isRequired: true,
        confidence: 0.8,
        manualEdited: false,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ];

    const signals = detectNonStandardHabilitationRequirements({
      parsedDocument: parsedDocument(),
      requirements
    });
    const decision = evaluateProcurementDecision({
      analysisId: "analysis-4",
      parsedDocument: parsedDocument(),
      requirements
    }).output;
    const visibleText = [...decision.alerts, ...decision.blockers].join(" ");

    expect(signals.length).toBeGreaterThanOrEqual(2);
    expect(visibleText).toMatch(/CREA|respons[aá]vel t[eé]cnico/i);
    expect(visibleText).not.toMatch(/empresa n[aã]o possui|documento pendente|documenta[cç][aã]o incompleta/i);
  });
});
