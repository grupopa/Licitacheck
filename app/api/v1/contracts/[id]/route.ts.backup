import { NextResponse } from "next/server";

import { requireApiKeyScope, checkApiKeyRateLimit, recordApiUsage } from "@/server/services/api-keys";
import { prisma } from "@/server/db";

type Params = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, { params }: Params) {
  const startTime = Date.now();
  const { id } = await params;

  const authResult = await requireApiKeyScope(request, "contracts:read");
  if ("error" in authResult) return authResult.error;

  const { auth } = authResult;

  if (!checkApiKeyRateLimit(auth.apiKeyId, auth.rateLimitPerMin)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again later." },
      { status: 429 }
    );
  }

  const contract = await prisma.contract.findFirst({
    where: {
      opportunityId: id,
      userId: auth.workspaceId, // workspaceId maps to owner userId for now
    },
    select: {
      id: true,
      contractNumber: true,
      status: true,
      signingDate: true,
      startDate: true,
      endDate: true,
      contractValueCents: true,
      paymentMethod: true,
      paymentTerms: true,
      installments: true,
      hasRetention: true,
      retentionPercent: true,
      currentDeliveryProgress: true,
      notes: true,
      createdAt: true,
    },
  });

  const duration = Date.now() - startTime;

  if (!contract) {
    recordApiUsage(auth, `/v1/contracts/${id}`, "GET", 404, duration);
    return NextResponse.json({ error: "Contract not found" }, { status: 404 });
  }

  recordApiUsage(auth, `/v1/contracts/${id}`, "GET", 200, duration);

  return NextResponse.json({
    ok: true,
    data: {
      id: contract.id,
      opportunityId: id,
      contractNumber: contract.contractNumber,
      status: contract.status,
      signingDate: contract.signingDate,
      startDate: contract.startDate,
      endDate: contract.endDate,
      valueCents: contract.contractValueCents,
      paymentMethod: contract.paymentMethod,
      paymentTerms: contract.paymentTerms,
      installments: contract.installments,
      hasRetention: contract.hasRetention,
      retentionPercent: contract.retentionPercent,
      deliveryProgress: contract.currentDeliveryProgress,
      notes: contract.notes,
      createdAt: contract.createdAt,
    },
  });
}
