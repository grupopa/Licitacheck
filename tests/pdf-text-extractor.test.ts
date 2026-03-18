import { describe, expect, it } from "vitest";

import {
  extractTextFromFile,
  hasMeaningfulExtractedText,
  normalizeExtractedPdfText
} from "@/server/services/extraction/pdf-text-extractor";

describe("normalizeExtractedPdfText", () => {
  it("preserves line structure while collapsing noisy spacing", () => {
    const normalized = normalizeExtractedPdfText(`
      8.2  Habilitação jurídica

        8.2.1    Deverá   ser apresentado    contrato social.


      8.2.2   Certificado de regularidade do FGTS válido.
    `);

    expect(normalized).toBe(
      [
        "8.2 Habilitação jurídica",
        "",
        "8.2.1 Deverá ser apresentado contrato social.",
        "",
        "8.2.2 Certificado de regularidade do FGTS válido."
      ].join("\n")
    );
  });
});

describe("hasMeaningfulExtractedText", () => {
  it("treats extremely short OCR noise as not meaningful", () => {
    expect(hasMeaningfulExtractedText("SCAN OK 12")).toBe(false);
  });

  it("accepts procurement text with enough content for downstream heuristics", () => {
    expect(
      hasMeaningfulExtractedText(
        "8.4.2 Certificado de regularidade do FGTS válido na data da sessão pública."
      )
    ).toBe(true);
  });
});

describe("extractTextFromFile", () => {
  it("extracts plain text files directly", async () => {
    const result = await extractTextFromFile(
      Buffer.from("Declaração de inexistência de fato impeditivo.\n"),
      "text/plain"
    );

    expect(result.extractionStatus).toBe("EXTRACTED");
    expect(result.unreadable).toBe(false);
    expect(result.text).toContain("Declaração");
  });
});
