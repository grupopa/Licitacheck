import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export const dynamic = "force-dynamic";

const mentionOnlyWhere = {
  isHighPriority: true,
  OR: [
    {
      AND: [
        { matchedClientCnpj: { not: null } },
        { matchedClientCnpj: { not: "" } },
      ],
    },
    {
      AND: [
        { matchedClientName: { not: null } },
        { matchedClientName: { not: "" } },
      ],
    },
  ],
} satisfies Prisma.MonitoredMessageWhereInput;

/**
 * GET /api/monitoring-v2/agent-messages
 * Lista mensagens coletadas pelo monitor local para o usuário logado.
 * Query params: ?page=1&limit=50&unreadOnly=false&portal=&compraId=
 */
export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const url = new URL(request.url);

    const page = Math.max(1, parseInt(url.searchParams.get("page") || "1", 10));
    const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));
    const unreadOnly = url.searchParams.get("unreadOnly") === "true";
    const portal = url.searchParams.get("portal") || undefined;
    const compraId = url.searchParams.get("compraId") || undefined;

    const where: Prisma.MonitoredMessageWhereInput = { userId: user.id, ...mentionOnlyWhere };
    if (unreadOnly) where.readAt = null;
    if (portal) where.portal = portal;
    if (compraId) where.compraId = compraId;

    const [messages, total] = await Promise.all([
      prisma.monitoredMessage.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          portal: true,
          cnpj: true,
          compraId: true,
          sender: true,
          text: true,
          parsedDate: true,
          rawDate: true,
          isHighPriority: true,
          highPriorityReason: true,
          matchedClientCnpj: true,
          matchedClientName: true,
          readAt: true,
          collectedAt: true,
          createdAt: true,
          sourceUrl: true,
        },
      }),
      prisma.monitoredMessage.count({ where }),
    ]);

    return NextResponse.json(
      {
        ok: true,
        messages,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/monitoring-v2/agent-messages",
      fallbackMessage: "Falha ao listar mensagens do monitor.",
    });
  }
}

/**
 * PATCH /api/monitoring-v2/agent-messages
 * Marca mensagens como lidas. Body: { messageIds: string[] } ou { markAll: true }
 */
export async function PATCH(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = (await request.json()) as { messageIds?: string[]; markAll?: boolean };

    if (body.markAll) {
      await prisma.monitoredMessage.updateMany({
        where: { userId: user.id, readAt: null, ...mentionOnlyWhere },
        data: { readAt: new Date() },
      });
      return NextResponse.json(
        { ok: true, message: "Todas as mensagens marcadas como lidas." },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!body.messageIds?.length) {
      return NextResponse.json(
        { error: "messageIds é obrigatório.", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    await prisma.monitoredMessage.updateMany({
      where: {
        id: { in: body.messageIds },
        userId: user.id,
        readAt: null,
      },
      data: { readAt: new Date() },
    });

    return NextResponse.json(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/monitoring-v2/agent-messages",
      fallbackMessage: "Falha ao marcar mensagens como lidas.",
    });
  }
}
