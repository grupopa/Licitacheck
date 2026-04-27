import { describe, expect, it } from "vitest";

import {
  classifyDocumentRole,
  selectBestDocumentForDeepAnalysis
} from "@/server/services/document-intelligence/document-role";

describe("document role classification", () => {
  it("classifies a main edital with high confidence", () => {
    const result = classifyDocumentRole({
      fileName: "edital-pregao.pdf",
      text: "Edital de pregão eletrônico. Habilitação. Sessão pública. Critério de julgamento.",
      sections: [
        { key: "objeto", title: "Objeto", startPage: 1, startIndex: 0, textPreview: "", confidence: 0.8 },
        { key: "habilitation", title: "Habilitação", startPage: 2, startIndex: 100, textPreview: "", confidence: 0.8 },
        { key: "judgmentCriteria", title: "Critério", startPage: 2, startIndex: 120, textPreview: "", confidence: 0.8 },
        { key: "clarifications", title: "Esclarecimentos", startPage: 3, startIndex: 180, textPreview: "", confidence: 0.8 },
        { key: "sanctions", title: "Sanções", startPage: 4, startIndex: 220, textPreview: "", confidence: 0.8 }
      ]
    });

    expect(result.role).toBe("main_edital");
    expect(result.confidence).toBeGreaterThanOrEqual(0.7);
    expect(result.isLikelyMainAnalysisDocument).toBe(true);
  });

  it("classifies termo de referencia", () => {
    const result = classifyDocumentRole({
      fileName: "termo-de-referencia.pdf",
      text: "Termo de referência. Especificações técnicas. Obrigações da contratada."
    });

    expect(result.role).toBe("termo_referencia");
  });

  it("classifies aviso without treating it as main edital", () => {
    const result = classifyDocumentRole({
      fileName: "aviso-de-licitacao.pdf",
      text: "Aviso de licitação. Publicação resumida do certame."
    });

    expect(result.role).toBe("aviso");
    expect(result.isLikelyMainAnalysisDocument).toBe(false);
  });

  it("classifies DFD", () => {
    expect(
      classifyDocumentRole({
        fileName: "dfd.pdf",
        text: "Documento de formalização da demanda para contratação."
      }).role
    ).toBe("dfd");
  });

  it("classifies ETP", () => {
    expect(
      classifyDocumentRole({
        fileName: "etp.pdf",
        text: "Estudo técnico preliminar com necessidade da contratação e solução escolhida."
      }).role
    ).toBe("etp");
  });

  it("selects edital over aviso and termo de referencia", () => {
    const selection = selectBestDocumentForDeepAnalysis([
      {
        item: "aviso",
        fileName: "aviso-de-licitacao.pdf",
        text: "Aviso de licitação."
      },
      {
        item: "edital",
        fileName: "edital-pregao.pdf",
        text: "Edital de pregão eletrônico. Sessão pública. Habilitação. Critério de julgamento. Impugnação. Sanções.",
        sections: [
          { key: "habilitation", title: "Habilitação", startPage: 2, startIndex: 0, textPreview: "", confidence: 0.8 },
          { key: "judgmentCriteria", title: "Critério", startPage: 2, startIndex: 0, textPreview: "", confidence: 0.8 },
          { key: "clarifications", title: "Impugnação", startPage: 3, startIndex: 0, textPreview: "", confidence: 0.8 },
          { key: "sanctions", title: "Sanções", startPage: 4, startIndex: 0, textPreview: "", confidence: 0.8 }
        ]
      },
      {
        item: "tr",
        fileName: "termo-de-referencia.pdf",
        text: "Termo de referência. Especificações técnicas."
      }
    ]);

    expect(selection.primary?.item).toBe("edital");
    expect(selection.status).toBe("deep_analysis_ready");
  });

  it("returns main_edital_not_found for aviso and extrato only", () => {
    const selection = selectBestDocumentForDeepAnalysis([
      {
        item: "aviso",
        fileName: "aviso-de-licitacao.pdf",
        text: "Aviso de licitação."
      },
      {
        item: "extrato",
        fileName: "extrato-publicacao.pdf",
        text: "Extrato de publicação."
      }
    ]);

    expect(selection.primary).toBeNull();
    expect(selection.status).toBe("main_edital_not_found");
    expect(selection.action).toBe("upload_correct_edital");
  });
});
