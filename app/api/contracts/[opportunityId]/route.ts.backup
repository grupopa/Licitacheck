import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  getOrCreateContract,
  getContractSummary,
  updateContract,
} from "@/server/services/contract/contract-service";

type Params = {
  params: Promise<{ opportunityId: string }>;
};

export async function GET(request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { opportunityId } = await params;

    const contract = await getOrCreateContract({
      userId: user.id,
      opportunityId,
    });

    return NextResponse.json({ ok: true, contract });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/contracts/[opportunityId]",
      fallbackMessage: "Falha ao carregar contrato.",
    });
  }
}

const updateSchema = z.object({
  contractNumber: z.string().optional().nullable(),
  signingDate: z.string().optional().nullable(),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  contractValueCents: z.number().int().optional().nullable(),
  paymentMethod: z.string().optional().nullable(),
  paymentTerms: z.string().optional().nullable(),
  installments: z.number().int().optional().nullable(),
  hasRetention: z.boolean().optional(),
  retentionPercent: z.number().int().optional().nullable(),
  status: z.enum(["DRAFT", "SIGNED", "ACTIVE", "SUSPENDED", "CONCLUDED", "CANCELLED"]).optional(),
  currentDeliveryProgress: z.number().int().min(0).max(100).optional(),
  notes: z.string().optional().nullable(),
});

export async function PUT(request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { opportunityId } = await params;
    const body = updateSchema.parse(await request.json());

    const contract = await updateContract({
      userId: user.id,
      opportunityId,
      data: body,
    });

    return NextResponse.json({ ok: true, contract });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PUT /api/contracts/[opportunityId]",
      fallbackMessage: "Falha ao atualizar contrato.",
    });
  }
}
