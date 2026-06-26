import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createQuoteRequest, listQuoteRequests } from "@/server/services/marketplace";
import { prisma } from "@/server/db";

const createSchema = z.object({
  opportunityId: z.string().min(1),
  supplierId: z.string().min(1),
  message: z.string().optional(),
  deadline: z.string().datetime().optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const workspace = await prisma.workspace.findFirst({
      where: { ownerId: user.id },
      select: { id: true },
    });

    if (!workspace) {
      return NextResponse.json({ error: "Workspace não encontrado." }, { status: 404 });
    }

    const quotes = await listQuoteRequests(workspace.id);
    return NextResponse.json({ ok: true, quotes });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/marketplace/quotes",
      fallbackMessage: "Falha ao listar cotações.",
    });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = createSchema.parse(await request.json());

    const quote = await createQuoteRequest({
      opportunityId: body.opportunityId,
      requesterUserId: user.id,
      supplierId: body.supplierId,
      message: body.message,
      deadline: body.deadline ? new Date(body.deadline) : undefined,
    });

    return NextResponse.json({ ok: true, quote }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/marketplace/quotes",
      fallbackMessage: "Falha ao criar solicitação de cotação.",
    });
  }
}
