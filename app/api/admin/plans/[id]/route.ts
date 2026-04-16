import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdatePlanSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { updatePlanById } from "@/server/admin/admin-service";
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
    const payload = adminUpdatePlanSchema.omit({ id: true }).parse(await request.json());
    await updatePlanById(id, payload);

    revalidatePath("/");
    revalidatePath("/pricing");
    revalidatePath("/admin");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "plan_updated",
      resourceType: "plan",
      resourceId: id,
      metadata: {
        name: payload.name,
        priceMonthlyCents: payload.priceMonthlyCents,
        analysesPerMonth: payload.analysesPerMonth,
        isActive: payload.isActive
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/admin/plans/[id]",
      fallbackMessage: "Falha ao atualizar o plano.",
      context: {
        planId: id
      }
    });
  }
}
