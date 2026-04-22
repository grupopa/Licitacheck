import { PDFDocument, StandardFonts } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

import { downloadOriginalDocumentFromUrl } from "@/server/services/analysis/document-source-gate";
import { extractTextFromPDF } from "@/server/services/pdf/extract-text";
import { parseDocumentStructure } from "@/server/services/parser/parse-document";
import type { StructuredExtractionResult } from "@/server/services/structured-extraction/types";

function arrayBufferFrom(buffer: Buffer) {
  const copy = new ArrayBuffer(buffer.byteLength);
  new Uint8Array(copy).set(buffer);
  return copy;
}

async function createNativeTextPdf(lines: string[]) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  let y = 790;

  for (const line of lines) {
    page.drawText(line, {
      x: 48,
      y,
      size: 11,
      font
    });
    y -= 18;
  }

  return Buffer.from(await pdf.save());
}

describe("document pipeline regression for real native-text PDF", () => {
  it("recognizes a downloaded edital as valid PDF, extracts page 1 and preserves critical fields", async () => {
    const pdf = await createNativeTextPdf([
      "PREFEITURA MUNICIPAL",
      "EDITAL DE PREGAO ELETRONICO 18/2026",
      "Processo Administrativo 16810/2026",
      "Plataforma BBMNET",
      "OBJETO: Contratacao de empresa para fornecimento de materiais de escritorio e expediente",
      "para atendimento das secretarias municipais.",
      "Criterio de julgamento: Menor preco",
      "Participacao exclusiva para ME/EPP.",
      "Recebimento das propostas ate 27/04/2026 as 08:59.",
      "SESSAO PUBLICA",
      "Abertura da sessao publica e analise das propostas: 27/04/2026 as 09:00.",
      "Modo de disputa: aberto.",
      "Valor estimado: R$ 5.775,00"
    ]);

    const downloaded = await downloadOriginalDocumentFromUrl({
      sourceUrl: "https://example.test/edital-18-2026",
      fallbackName: "edital-18-2026.pdf",
      fetcher: vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: {
          get: (name: string) =>
            name.toLowerCase() === "content-type"
              ? "application/octet-stream"
              : name.toLowerCase() === "content-length"
                ? String(pdf.byteLength)
                : null
        },
        arrayBuffer: async () => arrayBufferFrom(pdf)
      }))
    });

    expect(downloaded.mimeType).toBe("application/pdf");
    expect(downloaded.download.format).toBe("pdf");
    expect(downloaded.download.signatureAscii).toContain("%PDF");

    const structure = await extractTextFromPDF({
      documentId: "real-pdf-regression",
      buffer: downloaded.buffer,
      fileSizeBytes: downloaded.buffer.byteLength
    });

    expect(structure.pages[0]?.text).toContain("PREGAO ELETRONICO 18/2026");
    expect(structure.pages[0]?.text).toContain("Processo Administrativo 16810/2026");

    const parsed = parseDocumentStructure({
      documentId: "real-pdf-regression",
      structure
    });
    const structured = parsed.structuredExtraction as StructuredExtractionResult;

    expect(structured.fields.tipo_procedimento.value).toMatch(/Pregao Eletronico/i);
    expect(structured.fields.numero_compra.value).toBe("18/2026");
    expect(structured.fields.numero_processo.value).toBe("16810/2026");
    expect(structured.fields.criterio_julgamento.value).toMatch(/Menor preco/i);
    expect(structured.fields.plataforma.value).toMatch(/BBMNET/i);
    expect(structured.fields.propostas_fim.value).toBe("2026-04-27 08:59");
    expect(
      structured.diagnostics.candidateDates.some(
        (date) =>
          date.normalized === "2026-04-27 09:00" &&
          date.accepted &&
          /sessao publica/i.test(date.label ?? "")
      )
    ).toBe(true);
    expect(structured.fields.modo_disputa.value).toMatch(/aberto/i);
    expect(structured.fields.objeto.value).toContain("Contratacao de empresa");
    expect(structured.fields.exclusivo_me_epp.value).toBe("Sim");
    expect(structured.fields.valor_estimado.rawValue).toBe("R$ 5.775,00");
  });
});
