import { beforeEach, describe, expect, it, vi } from "vitest";

type CacheRow = {
  cacheKey: string;
  payload: unknown;
  itemCount: number;
  expiresAt: Date;
};

const rows = new Map<string, CacheRow>();

vi.mock("@/server/infra/database/db", () => ({
  prisma: {
    radarSearchCache: {
      findUnique: vi.fn(async ({ where }: { where: { cacheKey: string } }) => rows.get(where.cacheKey) ?? null),
      upsert: vi.fn(async ({ where, create, update }) => {
        const current = rows.get(where.cacheKey);
        const next = current ? { ...current, ...update } : create;
        rows.set(where.cacheKey, next);
        return next;
      }),
      update: vi.fn(async ({ where, data }) => {
        const current = rows.get(where.cacheKey);
        const next = { ...current, ...data } as CacheRow;
        rows.set(where.cacheKey, next);
        return next;
      })
    }
  }
}));

import {
  choosePrimaryPncpAttachment,
  persistPncpAttachments,
  readPncpAttachmentCollection,
  sanitizePncpAttachmentFileName,
  updatePncpAttachmentDownloadState
} from "@/server/services/radar/pncp-attachments-store";

describe("pncp attachments store", () => {
  beforeEach(() => {
    rows.clear();
  });

  it("sanitiza nomes com barra sem perder o numero do edital", () => {
    expect(sanitizePncpAttachmentFileName("27/2026.pdf")).toBe("27_2026.pdf");
    expect(sanitizePncpAttachmentFileName('15/2026:edital?.pdf')).toBe("15_2026_edital_.pdf");
  });

  it("persiste multiplos anexos e escolhe edital/aviso como principal", async () => {
    const collection = await persistPncpAttachments({
      editalId: "46634432000155-1-73/2026",
      files: [
        {
          url: "https://pncp.gov.br/pncp-api/v1/orgaos/46634432000155/compras/2026/73/arquivos/1",
          titulo: "Termo de Referencia.pdf",
          tipoDocumentoNome: "Termo de Referencia",
          sequencialDocumento: 1
        },
        {
          url: "https://pncp.gov.br/pncp-api/v1/orgaos/46634432000155/compras/2026/73/arquivos/4",
          titulo: "27/2026.pdf",
          tipoDocumentoNome: "Edital",
          sequencialDocumento: 4
        },
        {
          url: "https://pncp.gov.br/pncp-api/v1/orgaos/46634432000155/compras/2026/73/arquivos/5",
          titulo: "Estudo Tecnico Preliminar.zip",
          tipoDocumentoNome: "ETP",
          sequencialDocumento: 5
        }
      ]
    });

    const primary = choosePrimaryPncpAttachment(collection);

    expect(collection.attachments).toHaveLength(3);
    expect(primary?.originalName).toBe("27/2026.pdf");
    expect(primary?.sanitizedName).toBe("27_2026.pdf");
    expect(primary?.downloadUrl).toContain("/arquivos/4");
    expect(collection.attachments.filter((attachment) => attachment.isPrimary)).toHaveLength(1);
  });

  it("atualiza status e vinculo do anexo baixado para a analise", async () => {
    await persistPncpAttachments({
      editalId: "46634432000155-1-73/2026",
      files: [
        {
          url: "https://pncp.gov.br/pncp-api/v1/orgaos/46634432000155/compras/2026/73/arquivos/2",
          titulo: "Edital 27/2026.pdf",
          tipoDocumentoNome: "Edital",
          sequencialDocumento: 2
        }
      ]
    });

    await updatePncpAttachmentDownloadState({
      editalId: "46634432000155-1-73/2026",
      downloadUrl: "https://pncp.gov.br/pncp-api/v1/orgaos/46634432000155/compras/2026/73/arquivos/2",
      status: "DOWNLOADED",
      storageKey: "storage/uploads/a/Edital_27_2026.pdf",
      filePath: "storage/uploads/a/Edital_27_2026.pdf",
      uploadedDocumentId: "doc-1",
      mimeType: "application/pdf"
    });

    const collection = await readPncpAttachmentCollection("46634432000155-1-73/2026");
    const primary = choosePrimaryPncpAttachment(collection);

    expect(primary?.downloadStatus).toBe("DOWNLOADED");
    expect(primary?.storageKey).toBe("storage/uploads/a/Edital_27_2026.pdf");
    expect(primary?.uploadedDocumentId).toBe("doc-1");
  });
});
