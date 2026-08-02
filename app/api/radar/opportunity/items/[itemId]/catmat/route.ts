import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "item-catmat-route" });

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ itemId: string }> }
) {
  const route = "PATCH /api/radar/opportunity/items/[itemId]/catmat";

  try {
    const user = await requireCurrentUserForApi(request);

    if (user.role !== "ADMIN") {
      return NextResponse.json(
        {
          error: "Apenas administradores podem editar metadados de catálogo de itens do radar.",
          code: "FORBIDDEN"
        },
        { status: 403 }
      );
    }

    const { itemId } = await params;

    if (!itemId?.trim()) {
      return NextResponse.json({ error: "itemId é obrigatório.", code: "MISSING_PARAM" }, { status: 400 });
    }

    const body = await request.json();
    const { catmatCode, catserCode } = body as {
      catmatCode?: string | null;
      catserCode?: string | null;
    };

    const existing = await prisma.radarOpportunityItem.findUnique({ where: { id: itemId } });
    if (!existing) {
      return NextResponse.json({ error: "Item não encontrado.", code: "NOT_FOUND" }, { status: 404 });
    }

    const existingRaw = (existing.rawMetadata ?? {}) as Record<string, unknown>;
    const selectedCatmat = catmatCode ?? null;
    const selectedCatser = catserCode ?? null;

    const updated = await prisma.radarOpportunityItem.update({
      where: { id: itemId },
      data: {
        rawMetadata: {
          ...existingRaw,
          selectedCatmatCode: selectedCatmat,
          selectedCatserCode: selectedCatser,
          catalogCodeSource: selectedCatmat || selectedCatser ? "MANUAL" : null,
          catalogCodeConfidence: selectedCatmat || selectedCatser ? "HIGH" : null,
          catalogCodeUpdatedAt: new Date().toISOString(),
        },
        catmatCode: selectedCatmat,
        catserCode: selectedCatser,
        catalogCodeSource: selectedCatmat || selectedCatser ? "MANUAL" : null,
        catalogCodeConfidence: selectedCatmat || selectedCatser ? "HIGH" : null,
        catalogCodeUpdatedAt: selectedCatmat || selectedCatser ? new Date() : null,
      },
    });

    routeLogger.info("CATMAT/CATSER atualizado para item.", {
      itemId,
      catmatCode: selectedCatmat,
      catserCode: selectedCatser,
    });

    return NextResponse.json({
      id: updated.id,
      catmatCode: (updated as any).catmatCode,
      catserCode: (updated as any).catserCode,
      catalogCodeSource: (updated as any).catalogCodeSource,
      catalogCodeConfidence: (updated as any).catalogCodeConfidence,
    });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao atualizar CATMAT/CATSER do item." });
  }
}
