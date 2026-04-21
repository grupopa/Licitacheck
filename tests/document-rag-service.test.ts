import { describe, expect, it } from "vitest";

import { DocumentRagService } from "@/server/services/rag/document-rag-service";

class FakeRagService extends DocumentRagService {
  override async retrieveRelevantChunks() {
    return [
      {
        id: "chunk-1",
        uploadedDocumentId: "doc-1",
        documentName: "edital.pdf",
        documentBucket: "EDITAL" as const,
        chunkIndex: 0,
        content:
          "HABILITACAO TECNICA. A licitante devera apresentar atestado de capacidade tecnica e responsavel tecnico registrado no CREA. Pagina 12",
        score: 8.5
      },
      {
        id: "chunk-2",
        uploadedDocumentId: "doc-1",
        documentName: "edital.pdf",
        documentBucket: "EDITAL" as const,
        chunkIndex: 1,
        content: "A subcontratacao dos servicos e vedada pela Administracao. Pagina 18",
        score: 7.1
      }
    ];
  }
}

describe("DocumentRagService", () => {
  it("reports hidden requirements from retrieved edital chunks without overwriting structured fields", async () => {
    const result = await new FakeRagService().askDocument({
      documentId: "doc-1",
      question: "Quais exigencias podem afetar a habilitacao?",
      structuredExtraction: null
    });

    expect(result.hiddenRequirements.map((item) => item.title)).toEqual(
      expect.arrayContaining([
        "Atestado de capacidade técnica",
        "Responsável técnico ou conselho profissional",
        "Vedação ou restrição de subcontratação"
      ])
    );
    expect(result.hiddenRequirements[0]).toMatchObject({
      impact: expect.stringMatching(/alto|medio|baixo/),
      warning: expect.any(String),
      recommendedAction: expect.any(String),
      sourceText: expect.any(String),
      page: 12
    });
    expect(result.restrictionWarnings.length).toBeGreaterThan(0);
    expect(result.restrictionWarnings[0]).toMatchObject({
      message: expect.any(String),
      sourceText: expect.any(String),
      confidence: expect.any(Number)
    });
    expect(result.warnings.some((warning) => warning.includes("exigência"))).toBe(true);
    expect(result.citations.length).toBeGreaterThan(0);
  });
});
