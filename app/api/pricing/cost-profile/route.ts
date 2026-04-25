import { NextResponse } from "next/server";

import { pricingCostProfileSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { upsertUserCostProfile } from "@/server/services/pricing/pricing-engine";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = pricingCostProfileSchema.parse(await request.json());
    const profile = await upsertUserCostProfile({
      userId: user.id,
      defaultFreightCents: payload.defaultFreightCents,
      defaultTaxPercent: payload.defaultTaxPercent,
      defaultOperationalPercent: payload.defaultOperationalPercent,
      minimumMarginPercent: payload.minimumMarginPercent,
      targetMarginPercent: payload.targetMarginPercent,
      preferredSourceGroup: payload.preferredSourceGroup ?? null
    });

    return NextResponse.json({
      ok: true,
      profile
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/pricing/cost-profile",
      fallbackMessage: "Falha ao salvar perfil de custo."
    });
  }
}
