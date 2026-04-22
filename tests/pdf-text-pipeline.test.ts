import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ocrMock = vi.hoisted(() =>
  vi.fn(
    async (_input?: { pageNumbers?: number[] }) =>
      [] as Array<{
        pageNumber: number;
        text: string;
        charCount: number;
        orientationDegrees: number;
        confidence: number;
      }>
  )
);

vi.mock("@/server/services/pdf-text/ocr", () => ({
  runSelectiveOcr: ocrMock
}));

import {
  extractPdfTextPipeline,
  extractWithPdfJs,
  validatePdfBuffer
} from "@/server/services/pdf-text";
import { normalizePdfText } from "@/server/services/pdf-text/page-builder";
import * as pdfjsExtractor from "@/server/services/pdf-text/pdfjs";
import * as popplerExtractor from "@/server/services/pdf-text/poppler";

async function buildNativeTenderPdf(input?: { rotatedPage?: boolean }) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const paragraph =
    "Objeto: aquisicao de equipamentos de informatica para orgao municipal. " +
    "Criterio de julgamento: menor preco por item. " +
    "Datas: abertura em 22/04/2026 e envio de propostas ate 21/04/2026. " +
    "Valor estimado: R$ 123.456,78. ";

  for (let index = 0; index < 4; index += 1) {
    const page = pdf.addPage([595, 842]);

    if (input?.rotatedPage && index === 1) {
      page.setRotation(degrees(90));
    }

    page.drawText(`EDITAL DE PREGAO ELETRONICO ${index + 1}`, {
      x: 50,
      y: 780,
      size: 12,
      font
    });
    page.drawText(paragraph.repeat(8), {
      x: 50,
      y: 740,
      size: 10,
      font,
      maxWidth: 500,
      lineHeight: 12
    });
  }

  return Buffer.from(await pdf.save());
}

describe("pdf-text robust pipeline", () => {
  beforeEach(() => {
    ocrMock.mockClear();
    ocrMock.mockResolvedValue([]);
  });

  it("extracts native tender text with pdfjs and does not call OCR", async () => {
    const buffer = await buildNativeTenderPdf();
    const result = await extractPdfTextPipeline({
      documentId: "native-tender",
      buffer
    });
    const fullText = result.pages.map((page) => page.text).join("\n");

    expect(result.method).toBe("pdfjs");
    expect(result.usedFallback).toBe(false);
    expect(result.totalChars).toBeGreaterThan(3000);
    expect(result.quality.quality).toBe("good");
    expect(fullText).toContain("Objeto: aquisicao");
    expect(fullText).toContain("Criterio de julgamento");
    expect(fullText).toContain("22/04/2026");
    expect(fullText).toContain("R$ 123.456,78");
    expect(ocrMock).not.toHaveBeenCalled();
  });

  it("extracts rotated native PDF pages through pdfjs", async () => {
    const buffer = await buildNativeTenderPdf({ rotatedPage: true });
    const result = await extractWithPdfJs(buffer);

    expect(result.pages).toHaveLength(4);
    expect(result.totalChars).toBeGreaterThan(3000);
    expect(result.pages[1]?.text).toContain("Objeto: aquisicao");
  });

  it("records protected PDFs without rejecting them automatically", async () => {
    const protectedLikePdf = Buffer.from(
      "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Encrypt 2 0 R >>\nendobj\n%%EOF",
      "latin1"
    );
    const validation = await validatePdfBuffer(protectedLikePdf);

    expect(validation.pdfValid).toBe(true);
    expect(validation.isEncrypted).toBe(true);
  });

  it("normalizes PDF ligature characters with NFKC", () => {
    expect(normalizePdfText("office \uFB03 and flame \uFB02")).toContain(
      "office ffi and flame fl"
    );
  });

  it("runs OCR only for the bad page in a mixed PDF", async () => {
    const pdf = await PDFDocument.create();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const nativePage = pdf.addPage([595, 842]);
    for (let index = 0; index < 18; index += 1) {
      nativePage.drawText(
        `EDITAL PREGAO ELETRONICO linha ${index}. Objeto: aquisicao de insumos hospitalares para laboratorio municipal.`,
        { x: 50, y: 780 - index * 18, size: 10, font, maxWidth: 500 }
      );
    }
    const badPage = pdf.addPage([595, 842]);
    badPage.drawText("x", { x: 50, y: 780, size: 10, font });

    ocrMock.mockResolvedValueOnce([
      {
        pageNumber: 2,
        text: "QUALIFICACAO TECNICA OCR: exigir registro ANVISA e declaracao do fabricante.",
        charCount: 77,
        orientationDegrees: 90,
        confidence: 86
      }
    ]);

    const result = await extractPdfTextPipeline({
      documentId: "mixed-pdf",
      buffer: Buffer.from(await pdf.save())
    });

    expect(ocrMock).toHaveBeenCalledTimes(1);
    const firstOcrCall = ocrMock.mock.calls[0];
    expect(firstOcrCall?.[0]?.pageNumbers).toEqual([2]);
    expect(result.ocrPages).toHaveLength(1);
    expect(result.pages[1]?.text).toContain("ANVISA");
    expect(result.pageDiagnostics[0]?.usedOCR).toBe(false);
    expect(result.pageDiagnostics[1]?.usedOCR).toBe(true);
    expect(result.pageDiagnostics[1]?.warnings).toContain("ocr_orientation_corrected_90");
  });

  it("continues with Poppler when pdfjs fails in native extraction", async () => {
    const buffer = await buildNativeTenderPdf();
    const pdfjsSpy = vi
      .spyOn(pdfjsExtractor, "extractWithPdfJs")
      .mockRejectedValueOnce(new Error("Setting up fake worker failed: Cannot find module pdf.worker.mjs"));
    const popplerSpy = vi.spyOn(popplerExtractor, "extractWithPoppler");

    try {
      const result = await extractPdfTextPipeline({
        documentId: "pdfjs-worker-failure",
        buffer
      });

      expect(pdfjsSpy).toHaveBeenCalledTimes(1);
      expect(popplerSpy).toHaveBeenCalledTimes(1);
      expect(result.usedFallback).toBe(true);
      expect(result.nativeExtractorUsed).toBe("poppler");
      expect(result.logs.nativeExtractorUsed).toBe("poppler");
      expect(result.pages.length).toBeGreaterThan(0);
      expect(result.structure.normalizedText.length).toBeGreaterThan(0);
    } finally {
      pdfjsSpy.mockRestore();
      popplerSpy.mockRestore();
    }
  });
});
