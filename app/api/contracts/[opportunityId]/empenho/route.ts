import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/db";
import { createEmpenho, listEmpenhos } from "@/server/services/contract/post-sale-service";

type Params = { params: Promise<{ opportunityId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(_request);
    const { opportunityId } = await params;
    const contract = await prisma.contract.findUnique({ where: { opportunityId } });
    if (!contract || contract.userId !== user.id) {
      return NextResponse.json({ ok: true, empenhos: [] });
    }
    const empenhos = await listEmpenhos({ userId: user.id, contractId: contract.id });
    return NextResponse.json({ ok: true, empenhos });
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/contracts/[opportunityId]/empenho", fallbackMessage: "Falha ao listar empenhos." });
  }
}

const createSchema = z.object({
  empenhoNumber: z.string().optional(),
  empenhoDate: z.string().optional(),
  valueCents: z.number().int().positive(),
  description: z.string().optional(),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { opportunityId } = await params;
    const body = createSchema.parse(await request.json());

    const contract = await prisma.contract.findUnique({ where: { opportunityId } });
    if (!contract || contract.userId !== user.id) {
      return NextResponse.json({ ok: false, error: "Contrato não encontrado." }, { status: 404 });
    }

    const empenho = await createEmpenho({ ...body, userId: user.id, contractId: contract.id });
    return NextResponse.json({ ok: true, empenho });
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/contracts/[opportunityId]/empenho", fallbackMessage: "Falha ao registrar empenho." });
  }
}
