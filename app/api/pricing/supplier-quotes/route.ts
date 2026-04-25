import { NextResponse } from "next/server";

import { pricingSupplierQuoteSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createSupplierQuoteAndQueuePricing } from "@/server/services/pricing/pricing-engine";

function emptyToNull(value: string | null | undefined) {
  return value && value.trim().length > 0 ? value.trim() : null;
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = pricingSupplierQuoteSchema.parse(await request.json());
    const result = await createSupplierQuoteAndQueuePricing({
      userId: user.id,
      editalItemId: payload.editalItemId,
      supplierName: payload.supplierName,
      quoteTitle: emptyToNull(payload.quoteTitle),
      quotedUnitPriceCents: payload.quotedUnitPriceCents,
      quantity: payload.quantity ?? null,
      url: emptyToNull(payload.url),
      notes: emptyToNull(payload.notes),
      validUntil: payload.validUntil ? new Date(payload.validUntil) : null
    });

    return NextResponse.json({
      ok: true,
      result
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/pricing/supplier-quotes",
      fallbackMessage: "Falha ao registrar cotação de fornecedor."
    });
  }
}
