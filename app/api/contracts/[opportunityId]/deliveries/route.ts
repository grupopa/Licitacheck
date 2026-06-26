import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/db";
import { createDelivery, listDeliveries } from "@/server/services/contract/post-sale-service";

type Params = { params: Promise<{ opportunityId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(_request);
    const { opportunityId } = await params;
    const contract = await prisma.contract.findUnique({ where: { opportunityId } });
    if (!contract || contract.userId !== user.id) {
      return NextResponse.json({ ok: true, deliveries: [] });
    }
    const deliveries = await listDeliveries({ userId: user.id, contractId: contract.id });
    return NextResponse.json({ ok: true, deliveries });
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/contracts/[opportunityId]/deliveries", fallbackMessage: "Falha ao listar entregas." });
  }
}

const createSchema = z.object({
  description: z.string().min(1),
  deliveryDate: z.string().optional(),
  quantity: z.number().optional(),
  unit: z.string().optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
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

    const delivery = await createDelivery({ ...body, userId: user.id, contractId: contract.id });
    return NextResponse.json({ ok: true, delivery });
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/contracts/[opportunityId]/deliveries", fallbackMessage: "Falha ao registrar entrega." });
  }
}
