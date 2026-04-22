import { describe, expect, it, vi } from "vitest";

import { AppError } from "@/server/errors/app-error";
import {
  detectDocumentFormat,
  downloadOriginalDocumentFromUrl,
  isKnownPublicEditalPageUrl,
  resolveOriginalSourceUrls,
  resolveOriginalSourceUrl,
  validateDocumentSourceForParse,
  type GateDocumentReference
} from "@/server/services/analysis/document-source-gate";

function expectCode(error: unknown, code: string) {
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

function pdfBuffer() {
  return Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF");
}

function fakeDocument(overrides?: Partial<GateDocumentReference>): GateDocumentReference {
  return {
    documentId: "doc-1",
    originalName: "edital.pdf",
    storagePath: "storage/analysis/edital.pdf",
    mimeType: "application/pdf",
    fileSizeBytes: pdfBuffer().byteLength,
    ...overrides
  };
}

function fakeStorage(files: Record<string, Buffer>) {
  return {
    exists: vi.fn(async (storagePath: string) => Object.prototype.hasOwnProperty.call(files, storagePath)),
    read: vi.fn(async (storagePath: string) => files[storagePath] ?? Buffer.alloc(0))
  };
}

function arrayBufferFrom(buffer: Buffer) {
  const copy = new ArrayBuffer(buffer.byteLength);
  new Uint8Array(copy).set(buffer);
  return copy;
}

describe("document source gate", () => {
  it("bloqueia edital sem documento vinculado", async () => {
    await expect(
      validateDocumentSourceForParse({
        document: null,
        storage: fakeStorage({})
      })
    ).rejects.toSatisfy((error) => {
      expectCode(error, "DOCUMENT_URL_MISSING");
      return true;
    });
  });

  it("bloqueia storageKey vazio ou invalido", async () => {
    await expect(
      validateDocumentSourceForParse({
        document: fakeDocument({ storagePath: " " }),
        storage: fakeStorage({})
      })
    ).rejects.toSatisfy((error) => {
      expectCode(error, "DOCUMENT_NOT_FOUND_IN_STORAGE");
      return true;
    });
  });

  it("bloqueia arquivo ausente no storage", async () => {
    await expect(
      validateDocumentSourceForParse({
        document: fakeDocument(),
        storage: fakeStorage({})
      })
    ).rejects.toSatisfy((error) => {
      expectCode(error, "DOCUMENT_NOT_FOUND_IN_STORAGE");
      return true;
    });
  });

  it("bloqueia arquivo vazio", async () => {
    const document = fakeDocument({ fileSizeBytes: 0 });

    await expect(
      validateDocumentSourceForParse({
        document,
        storage: fakeStorage({
          [document.storagePath as string]: Buffer.alloc(0)
        })
      })
    ).rejects.toSatisfy((error) => {
      expectCode(error, "DOCUMENT_EMPTY");
      return true;
    });
  });

  it("bloqueia documento que nao e PDF real", async () => {
    const document = fakeDocument({ originalName: "edital.pdf", fileSizeBytes: 12 });

    await expect(
      validateDocumentSourceForParse({
        document,
        storage: fakeStorage({
          [document.storagePath as string]: Buffer.from("not a pdf")
        })
      })
    ).rejects.toSatisfy((error) => {
      expectCode(error, "DOCUMENT_UNSUPPORTED");
      return true;
    });
  });

  it("identifica HTML salvo como PDF com motivo especifico", async () => {
    const document = fakeDocument({ originalName: "edital.pdf", fileSizeBytes: 42 });

    await expect(
      validateDocumentSourceForParse({
        document,
        storage: fakeStorage({
          [document.storagePath as string]: Buffer.from("<!doctype html><html>erro</html>")
        })
      })
    ).rejects.toSatisfy((error) => {
      expectCode(error, "DOCUMENT_INVALID_DOWNLOAD");
      expect((error as AppError).details).toMatchObject({
        detectedFormat: "html",
        detectedMimeType: "text/html"
      });
      return true;
    });
  });

  it("detecta PDF real por magic bytes mesmo com MIME declarado errado", async () => {
    const buffer = pdfBuffer();
    const detected = detectDocumentFormat(buffer);

    expect(detected.format).toBe("pdf");
    expect(detected.mimeType).toBe("application/pdf");

    const downloaded = await downloadOriginalDocumentFromUrl({
      sourceUrl: "https://example.test/download",
      fallbackName: "edital.pdf",
      fetcher: vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: {
          get: (name: string) =>
            name.toLowerCase() === "content-type"
              ? "text/html; charset=utf-8"
              : name.toLowerCase() === "content-length"
                ? String(buffer.byteLength)
                : null
        },
        arrayBuffer: async () => arrayBufferFrom(buffer)
      }))
    });

    expect(downloaded.mimeType).toBe("application/pdf");
    expect(downloaded.download.contentType).toBe("text/html; charset=utf-8");
    expect(downloaded.download.format).toBe("pdf");
    expect(downloaded.download.contentLength).toBe(buffer.byteLength);
  });

  it("diferencia falha de download na reextracao", async () => {
    await expect(
      downloadOriginalDocumentFromUrl({
        sourceUrl: "https://example.test/edital.pdf",
        fetcher: vi.fn(async () => ({
          ok: false,
          status: 404,
          statusText: "Not Found",
          headers: { get: () => "application/pdf" },
          arrayBuffer: async () => arrayBufferFrom(Buffer.alloc(0))
        }))
      })
    ).rejects.toSatisfy((error) => {
      expectCode(error, "DOCUMENT_DOWNLOAD_FAILED");
      return true;
    });
  });

  it("mantem reprocessamento bloqueado quando nao ha documento original", async () => {
    expect(resolveOriginalSourceUrl([])).toBeNull();

    await expect(
      validateDocumentSourceForParse({
        document: null,
        storage: fakeStorage({})
      })
    ).rejects.toSatisfy((error) => {
      expectCode(error, "DOCUMENT_URL_MISSING");
      return true;
    });
  });

  it("separa pageUrl PNCP de documentUrl e nao usa a pagina publica como PDF", () => {
    const pageUrl = "https://pncp.gov.br/app/editais/46634432000155/2026/73";
    const firstAttachment = "https://pncp.gov.br/pncp-api/v1/orgaos/46634432000155/compras/2026/73/arquivos/1";
    const editalAttachment = "https://pncp.gov.br/pncp-api/v1/orgaos/46634432000155/compras/2026/73/arquivos/5";

    expect(isKnownPublicEditalPageUrl(pageUrl)).toBe(true);

    const resolved = resolveOriginalSourceUrls([
      {
        label: "Portal oficial (PNCP)",
        type: "page",
        pageUrl,
        url: pageUrl
      },
      {
        label: "Arquivo da publicacao: comprovante.pdf",
        type: "document",
        documentUrl: firstAttachment,
        url: firstAttachment
      },
      {
        label: "Arquivo da publicacao: edital.zip",
        type: "document",
        documentUrl: editalAttachment,
        url: editalAttachment
      }
    ]);

    expect(resolved.pageUrl).toBe(pageUrl);
    expect(resolved.documentUrl).toBe(editalAttachment);
    expect(resolved.resolvedDownloadSource).toBe("documentUrl");
    expect(resolveOriginalSourceUrl([{ label: "Portal oficial (PNCP)", url: pageUrl }])).toBeNull();
  });

  it("retorna documentUrl ausente quando sourceReferences contem apenas pageUrl", () => {
    const pageUrl = "https://pncp.gov.br/app/editais/46634432000155/2026/73";

    expect(resolveOriginalSourceUrls([{ type: "page", pageUrl, url: pageUrl }])).toMatchObject({
      pageUrl,
      documentUrl: null,
      resolvedDownloadSource: "none"
    });
  });

  it("permite reextracao bem-sucedida seguida de validacao para parse", async () => {
    const buffer = pdfBuffer();
    const downloaded = await downloadOriginalDocumentFromUrl({
      sourceUrl: "https://example.test/edital.pdf",
      fetcher: vi.fn(async () => ({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: { get: () => "application/pdf" },
        arrayBuffer: async () => arrayBufferFrom(buffer)
      }))
    });

    const document = fakeDocument({
      documentId: "downloaded-doc",
      originalName: downloaded.originalName,
      storagePath: "storage/new/edital.pdf",
      mimeType: downloaded.mimeType,
      fileSizeBytes: downloaded.buffer.byteLength
    });
    const validated = await validateDocumentSourceForParse({
      document,
      storage: fakeStorage({
        [document.storagePath as string]: downloaded.buffer
      })
    });

    expect(validated.document.documentId).toBe("downloaded-doc");
    expect(validated.mimeType).toBe("application/pdf");
    expect(validated.buffer.byteLength).toBeGreaterThan(0);
  });
});
