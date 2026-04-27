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
      ...decision.favorPoints,
      ...decision.attentionPoints
    ].join(" ");

    expect(decision.decision).toBe("PARTICIPAR");
    expect(decision.sourceVersion).toBe("v2");
    expect(visibleText).not.toMatch(/score|classifica[cç][aã]o|risk model|match level|modelo/i);
  });

  it("keeps documentation as generic reminders only", () => {
    const decision = evaluateProcurementDecision({
      analysisId: "analysis-2",
      parsedDocument: parsedDocument(),
      requirements: []
    }).output;
    const visibleText = decision.attentionPoints.join(" ");

    expect(decision.decision).toBe("PARTICIPAR");
    expect(visibleText).toContain("Confira a validade dos documentos de habilitação antes de entrar");
    expect(visibleText).not.toMatch(/documento pendente|certid[aã]o vencida|documenta[cç][aã]o incompleta|certid[aã]o pendente|ausente/i);
  });

  it("keeps critical ambiguity as ANALISAR instead of automatic discard", () => {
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

    expect(decision.decision).toBe("ANALISAR");
    expect(decision.summary).toMatch(/analisar|conferir|inconclusiva/i);
  });

  it("keeps missing critical fields as ANALISAR with low extraction confidence", () => {
    const base = parsedDocument();
    const decisionResult = evaluateProcurementDecision({
      analysisId: "analysis-missing",
      parsedDocument: parsedDocument({
        fields: {
          ...base.fields,
          estimated_total_value: {
            normalizedValue: null,
            displayValue: "Nao encontrado",
            confidence: 0,
            sourcePage: null,
            sourceTextSnippet: "",
            matchedLabel: "",
            alternatives: [],
            extractionMethod: "test",
            status: "missing"
          },
          session_datetime: {
            normalizedValue: null,
            displayValue: "Nao encontrado",
            confidence: 0,
            sourcePage: null,
            sourceTextSnippet: "",
            matchedLabel: "",
            alternatives: [],
            extractionMethod: "test",
            status: "missing"
          }
        }
      }),
      requirements: []
    });

    expect(decisionResult.output.decision).toBe("ANALISAR");
    expect(decisionResult.output.summary).toMatch(/balanço antes da proposta|analisar com cautela/i);
    expect(decisionResult.internal.extractionConfidence).toBeLessThan(0.65);
    expect(decisionResult.internal.missingFields).toEqual(
      expect.arrayContaining(["valor estimado", "sessão ou fim de propostas"])
    );
  });

  it("keeps low confidence without explicit blocker as ANALISAR", () => {
    const base = parsedDocument();
    const decisionResult = evaluateProcurementDecision({
      analysisId: "analysis-low-confidence",
      parsedDocument: parsedDocument({
        fields: {
          ...base.fields,
          main_object: {
            ...base.fields.main_object!,
            confidence: 0.42
          },
          estimated_total_value: {
            ...base.fields.estimated_total_value!,
            confidence: 0.42
          },
          session_datetime: {
            ...base.fields.session_datetime!,
            confidence: 0.42
          }
        }
      }),
      requirements: []
    });

    expect(decisionResult.output.decision).toBe("ANALISAR");
    expect(decisionResult.internal.discardReasons).toHaveLength(0);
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
    const visibleText = decision.attentionPoints.join(" ");

    expect(signals.length).toBeGreaterThanOrEqual(2);
    expect(visibleText).toMatch(/CREA|respons[aá]vel t[eé]cnico/i);
    expect(visibleText).not.toMatch(/empresa n[aã]o possui|documento pendente|documenta[cç][aã]o incompleta/i);
    expect(decision.decision).toBe("ANALISAR");
  });

  it("participa em Dispensa Eletronica com campos centrais extraidos mesmo com confianca moderada", () => {
    // Cenario real: PMMG Dispensa Eletronica, objeto + valor + sessao extraidos.
    // Critério, modo de disputa e plataforma recebem defaults pela modalidade,
    // entao nao devem derrubar a decisao para ANALISAR.
    const base = parsedDocument();
    const decisionResult = evaluateProcurementDecision({
      analysisId: "analysis-dispensa",
      parsedDocument: parsedDocument({
        fields: {
          ...base.fields,
          main_object: {
            ...base.fields.main_object!,
            confidence: 0.62
          },
          estimated_total_value: {
            ...base.fields.estimated_total_value!,
            normalizedValue: 180_000,
            displayValue: "R$ 180.000,00",
            confidence: 0.6
          },
          session_datetime: {
            ...base.fields.session_datetime!,
            confidence: 0.58
          }
        }
      }),
      requirements: []
    });

    expect(decisionResult.output.decision).toBe("PARTICIPAR");
    expect(decisionResult.internal.extractionConfidence).toBeGreaterThanOrEqual(0.5);
  });

  it("permite PARTICIPAR quando apenas um campo nao-critico (sessao/fim) esta ausente", () => {
    // Se objeto + valor estao claros, a falta somente de sessao nao deve
    // transformar a decisao em ANALISAR.
    const base = parsedDocument();
    const decisionResult = evaluateProcurementDecision({
      analysisId: "analysis-sessao-ausente",
      parsedDocument: parsedDocument({
        fields: {
          ...base.fields,
          session_datetime: {
            normalizedValue: null,
            displayValue: "Nao encontrado",
            confidence: 0,
            sourcePage: null,
            sourceTextSnippet: "",
            matchedLabel: "",
            alternatives: [],
            extractionMethod: "test",
            status: "missing"
          },
          proposal_deadline: {
            normalizedValue: "2026-05-20T09:00",
            displayValue: "20/05/2026 09:00",
            confidence: 0.78,
            sourcePage: 1,
            sourceTextSnippet: "Encerramento de propostas: 20/05/2026 09:00",
            matchedLabel: "encerramento de propostas",
            alternatives: [],
            extractionMethod: "test",
            status: "extracted"
          }
        }
      }),
      requirements: []
    });

    expect(decisionResult.output.decision).toBe("PARTICIPAR");
  });

  it("only discards when there is an explicit strong discard reason", () => {
    const base = parsedDocument();
    const requirements: ExtractedRequirement[] = [
      "Registro no CREA obrigatório.",
      "Responsável técnico obrigatório.",
      "Equipe técnica mínima obrigatória."
    ].map((description, index) => ({
      id: `req-blocker-${index}`,
      analysisId: "analysis-blocker",
      category: "QUALIFICACAO_TECNICA",
      status: "DETECTED",
      title: "Qualificacao tecnica",
      description,
      sourceSection: null,
      sourceExcerpt: description,
      isRequired: true,
      confidence: 0.9,
      manualEdited: false,
      createdAt: new Date(),
      updatedAt: new Date()
    }));

    const decisionResult = evaluateProcurementDecision({
      analysisId: "analysis-blocker",
      parsedDocument: parsedDocument({
        fields: {
          ...base.fields,
          estimated_total_value: {
            ...base.fields.estimated_total_value!,
            normalizedValue: 50_000,
            displayValue: "R$ 50.000,00"
          }
        }
      }),
      requirements
    });

    expect(decisionResult.output.decision).toBe("DESCARTAR");
    expect(decisionResult.internal.discardReasons).toEqual(
      expect.arrayContaining(["Baixo valor estimado combinado com múltiplas exigências impeditivas"])
    );
  });
});
