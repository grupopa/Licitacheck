import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateBidProfileSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { updateAdminBidProfileById } from "@/server/admin/admin-control-mutation-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const payload = adminUpdateBidProfileSchema.parse(await request.json());

    const updated = await updateAdminBidProfileById({
      bidProfileId: id,
      mode: payload.mode,
      isEnabled: payload.isEnabled,
      minBidCents: payload.minBidCents ?? null,
      maxBidCents: payload.maxBidCents ?? null,
      decrementStepCents: payload.decrementStepCents ?? null,
      maxRounds: payload.maxRounds,
      targetWinRate: payload.targetWinRate ?? null
    });

    revalidatePath("/admin/robo-lances");
    revalidatePath("/opportunities/bidding");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "bid_profile_updated_by_admin",
      resourceType: "bid_profile",
      resourceId: id,
      metadata: {
        mode: updated.mode,
        isEnabled: updated.isEnabled,
        userId: updated.user.id,
        analysisId: updated.analysis.id
      }
    });

    return NextResponse.json(
      {
        ok: true,
        profile: {
          id: updated.id,
          mode: updated.mode,
          isEnabled: updated.isEnabled,
          minBidCents: updated.minBidCents,
          maxBidCents: updated.maxBidCents,
          decrementStepCents: updated.decrementStepCents,
          maxRounds: updated.maxRounds,
          targetWinRate: updated.targetWinRate,
          updatedAt: updated.updatedAt.toISOString()
        }
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/admin/bidding-bots/[id]",
      fallbackMessage: "Falha ao atualizar robô de lances.",
      context: {
        bidProfileId: id
      }
    });
  }
}
