import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getUserCostProfile, upsertUserCostProfile } from "@/server/services/pricing/cost-profile-service";
import { pricingCostProfileSchema } from "@/lib/validators";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const profile = await getUserCostProfile(user.id);
    return NextResponse.json({ profile });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/pricing/cost-profile",
      fallbackMessage: "Falha ao carregar perfil de custo."
    });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = pricingCostProfileSchema.parse(await request.json());
    const profile = await upsertUserCostProfile(user.id, {
      defaultFreightCents: payload.defaultFreightCents,
      defaultTaxPercent: payload.defaultTaxPercent,
      defaultOperationalPercent: payload.defaultOperationalPercent,
      minimumMarginPercent: payload.minimumMarginPercent,
      targetMarginPercent: payload.targetMarginPercent,
      preferredSourceGroup: payload.preferredSourceGroup ?? null
    });

    return NextResponse.json({ ok: true, profile });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/pricing/cost-profile",
      fallbackMessage: "Falha ao salvar perfil de custo."
    });
  }
}
