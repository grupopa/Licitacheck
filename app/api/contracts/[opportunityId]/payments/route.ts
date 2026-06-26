import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/db";
import { createPaymentSchedule, listPaymentSchedule, markPaymentReceived } from "@/server/services/contract/post-sale-service";

type Params = { params: Promise<{ opportunityId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(_request);
    const { opportunityId } = await params;
    const contract = await prisma.contract.findUnique({ where: { opportunityId } });
    if (!contract || contract.userId !== user.id) {
      return NextResponse.json({ ok: true, payments: [] });
    }
    const payments = await listPaymentSchedule({ userId: user.id, contractId: contract.id });
    return NextResponse.json({ ok: true, payments });
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/contracts/[opportunityId]/payments", fallbackMessage: "Falha ao listar pagamentos." });
  }
}

const createSchema = z.object({
  installmentNumber: z.number().int().positive(),
  dueDate: z.string().min(1),
  valueCents: z.number().int().positive(),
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

    const payment = await createPaymentSchedule({ ...body, userId: user.id, contractId: contract.id });
    return NextResponse.json({ ok: true, payment });
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/contracts/[opportunityId]/payments", fallbackMessage: "Falha ao agendar pagamento." });
  }
}

const markReceivedSchema = z.object({
  paymentId: z.string().min(1),
  paidValueCents: z.number().int().positive().optional(),
});

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = markReceivedSchema.parse(await request.json());

    const payment = await markPaymentReceived({ userId: user.id, ...body });
    return NextResponse.json({ ok: true, payment });
  } catch (error) {
    return handleApiRouteError({ error, route: "PATCH /api/contracts/[opportunityId]/payments", fallbackMessage: "Falha ao marcar pagamento como recebido." });
  }
}
