import { describe, expect, it } from "vitest";

import { adaptStructuredExtractionToLegacyFields } from "@/server/services/structured-extraction/legacy-adapter";
import { STRUCTURED_FIELD_KEYS } from "@/server/services/structured-extraction/extractor";
import type { StructuredExtractionResult, StructuredFieldKey } from "@/server/services/structured-extraction/types";

function emptyStructuredResult(): StructuredExtractionResult {
  const fields = Object.fromEntries(
    STRUCTURED_FIELD_KEYS.map((key) => [
      key,
      {
        value: null,
        rawValue: undefined,
        sourceText: "",
        page: null,
        confidence: 0
      }
    ])
  ) as StructuredExtractionResult["fields"];

  return {
    extractionStatus: "partial",
    confidence: 0.5,
    fields,
    diagnostics: {
      usedOCR: false,
      pagesRead: 1,
      conflicts: [],
      fieldConflicts: {},
      missingFields: [],
      warnings: [],
      alerts: [],
      candidateDates: [],
      evidenceLog: []
    },
    uiSummary: {
      objeto: "",
      orgao: "",
      valorEstimado: "",
      propostas: "",
      sessaoLances: "",
      criterio: "",
      plataforma: "",
      exclusivoMeEpp: "",
      principaisExigencias: "",
      prazosImportantes: "",
      alertas: []
    }
  };
}

describe("structured extraction legacy adapter", () => {
  it("does not mark repeated semantically equivalent object descriptions as ambiguous", () => {
    const structured = emptyStructuredResult();
    structured.fields.objeto = {
      value: "Contratacao de empresa para fornecimento de cadeiras gamer e cadeira para escritorio",
      rawValue: "Contratacao de empresa para fornecimento de cadeiras gamer e cadeira para escritorio",
      sourceText: "Objeto: Contratacao de empresa para fornecimento de cadeiras gamer e cadeira para escritorio.",
      page: 1,
      confidence: 0.58
    };
    structured.diagnostics.evidenceLog.push({
      field: "objeto",
      selected: {
        field: "objeto",
        value: structured.fields.objeto.value,
        rawValue: structured.fields.objeto.rawValue,
        sourceText: structured.fields.objeto.sourceText,
        page: 1,
        confidence: 0.58,
        score: 8,
        label: "objeto",
        reason: "Objeto principal"
      },
      candidates: [
        {
          field: "objeto",
          value: structured.fields.objeto.value,
          rawValue: structured.fields.objeto.rawValue,
          sourceText: structured.fields.objeto.sourceText,
          page: 1,
          confidence: 0.58,
          score: 8,
          label: "objeto",
          reason: "Objeto principal"
        },
        {
          field: "objeto",
          value: "Fornecimento de cadeiras gamer e cadeiras de escritorio para atendimento da Secretaria",
          rawValue: "Fornecimento de cadeiras gamer e cadeiras de escritorio para atendimento da Secretaria",
          sourceText: "Resumo do objeto: Fornecimento de cadeiras gamer e cadeiras de escritorio.",
          page: 2,
          confidence: 0.56,
          score: 7,
          label: "resumo do objeto",
          reason: "Objeto repetido"
        }
      ],
      discarded: []
    });

    const adapted = adaptStructuredExtractionToLegacyFields({
      structured,
      keys: ["main_object"]
    });

    expect(adapted.fields.main_object?.status).toBe("extracted");
    expect(adapted.fields.main_object?.displayValue).toMatch(/cadeiras gamer/i);
    expect(adapted.ambiguities).toHaveLength(0);
  });

  it("marks ambiguity only when object candidates really conflict", () => {
    const structured = emptyStructuredResult();
    structured.fields.objeto = {
      value: "Contratacao de empresa para fornecimento de cadeiras gamer",
      rawValue: "Contratacao de empresa para fornecimento de cadeiras gamer",
      sourceText: "Objeto: Contratacao de empresa para fornecimento de cadeiras gamer.",
      page: 1,
      confidence: 0.82
    };
    const conflictingField: StructuredFieldKey = "objeto";
    structured.diagnostics.evidenceLog.push({
      field: conflictingField,
      selected: {
        field: conflictingField,
        value: structured.fields.objeto.value,
        rawValue: structured.fields.objeto.rawValue,
        sourceText: structured.fields.objeto.sourceText,
        page: 1,
        confidence: 0.82,
        score: 8,
        label: "objeto",
        reason: "Objeto principal"
      },
      candidates: [
        {
          field: conflictingField,
          value: structured.fields.objeto.value,
          rawValue: structured.fields.objeto.rawValue,
          sourceText: structured.fields.objeto.sourceText,
          page: 1,
          confidence: 0.82,
          score: 8,
          label: "objeto",
          reason: "Objeto principal"
        },
        {
          field: conflictingField,
          value: "Contratacao de servicos de pavimentacao asfaltica",
          rawValue: "Contratacao de servicos de pavimentacao asfaltica",
          sourceText: "Objeto: Contratacao de servicos de pavimentacao asfaltica.",
          page: 2,
          confidence: 0.8,
          score: 7,
          label: "objeto",
          reason: "Objeto conflitante"
        }
      ],
      discarded: []
    });

    const adapted = adaptStructuredExtractionToLegacyFields({
      structured,
      keys: ["main_object"]
    });

    expect(adapted.fields.main_object?.status).toBe("ambiguous");
    expect(adapted.ambiguities).toHaveLength(1);
  });
});
