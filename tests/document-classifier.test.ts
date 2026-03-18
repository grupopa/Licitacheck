import { describe, expect, it } from "vitest";

import { classifyDocument } from "@/server/services/classification/document-classifier";

describe("classifyDocument", () => {
  it("classifies FGTS documents and detects the apparent expiry date", () => {
    const result = classifyDocument({
      fileName: "fgts_marco_2026.pdf",
      extractedText:
        "Certificado de Regularidade do FGTS. CRF válido até 15/04/2026."
    });

    expect(result.category).toBe("FGTS");
    expect(result.expiryDate?.toISOString()).toBe("2026-04-15T00:00:00.000Z");
    expect(result.confidence).toBeGreaterThan(0.7);
  });

  it("classifies falência certificates and detects the issue date", () => {
    const result = classifyDocument({
      fileName: "certidao_falencia.pdf",
      extractedText:
        "Certidão negativa de falência emitida em 05/03/2026 pelo distribuidor da sede."
    });

    expect(result.category).toBe("FALENCIA_CONCORDATA");
    expect(result.issueDate?.toISOString()).toBe("2026-03-05T00:00:00.000Z");
  });

  it("keeps low-confidence files as unknown when textual clues are insufficient", () => {
    const result = classifyDocument({
      fileName: "arquivo_diverso.pdf",
      extractedText: "Documento digitalizado sem conteúdo aproveitável."
    });

    expect(result.category).toBe("UNKNOWN");
    expect(result.confidence).toBeLessThan(0.5);
  });
});
