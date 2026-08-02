import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asPages(value: unknown) {
  return Array.isArray(value)
    ? value.map((page) => {
        const record = asRecord(page);
        const text = typeof record.text === "string" ? record.text : "";

        return {
          pageNumber: typeof record.pageNumber === "number" ? record.pageNumber : null,
          charCount: typeof record.charCount === "number" ? record.charCount : text.length
        };
      })
    : [];
}

function asPageDiagnostics(value: unknown) {
  return Array.isArray(value) ? value.map((item) => asRecord(item)) : [];
}

function previewPage(rawResponse: Record<string, unknown>, index: number) {
  const pages = Array.isArray(rawResponse.pages) ? rawResponse.pages : [];
  const page = asRecord(pages[index]);
  const text = typeof page.text === "string" ? page.text : "";

  return text.slice(0, 500);
}

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const document = await prisma.uploadedDocument.findFirst({
      where: {
        id,
        analysis: {
          is: {
            userId: user.id
          }
        }
      },
      include: {
        rawExtractions: {
          orderBy: {
            createdAt: "desc"
          },
          take: 1
        }
      }
    });

    if (!document) {
      throw new AppError({
        message: "Documento nao encontrado.",
        code: "DOCUMENT_NOT_FOUND",
        statusCode: 404
      });
    }

    const rawExtraction = document.rawExtractions[0];

    if (!rawExtraction) {
      throw new AppError({
        message: "Texto bruto ainda nao foi persistido para este documento.",
        code: "DOCUMENT_RAW_TEXT_NOT_FOUND",
        statusCode: 404,
        exposeMessage: true
      });
    }

    const rawResponse = asRecord(rawExtraction.rawResponse);
    const validation = asRecord(rawResponse.validation);

    return NextResponse.json({
      ok: true,
      debugText: {
        method: rawResponse.method ?? rawExtraction.provider,
        totalChars: rawResponse.totalChars ?? null,
        avgChars: rawResponse.avgChars ?? null,
        quality: rawResponse.quality ?? null,
        pages: asPages(rawResponse.pages),
        pageDiagnostics: asPageDiagnostics(rawResponse.pageDiagnostics),
        previewPage1: previewPage(rawResponse, 0),
        previewPage2: previewPage(rawResponse, 1),
        isEncrypted: validation.isEncrypted ?? null,
        ocrUsed: rawResponse.ocrUsed ?? false
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/documents/[id]/debug-text",
      fallbackMessage: "Falha ao consultar texto bruto do documento.",
      context: {
        documentId: id
      }
    });
  }
}
