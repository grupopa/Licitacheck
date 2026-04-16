import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateSubscriptionSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { updateAdminSubscriptionById } from "@/server/admin/admin-control-mutation-service";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "BILLING_VIEW");
    const payload = adminUpdateSubscriptionSchema.parse(await request.json());
    const updated = await updateAdminSubscriptionById({
      subscriptionId: id,
      planKey: payload.planKey,
      status: payload.status,
      currentPeriodEnd: payload.currentPeriodEnd ? new Date(payload.currentPeriodEnd) : undefined
    });

    revalidatePath("/admin/assinaturas");
    revalidatePath("/admin/financeiro");
    revalidatePath("/admin/monetizacao");
    revalidatePath("/pricing");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "subscription_updated_by_admin",
      resourceType: "subscription",
      resourceId: id,
      metadata: {
        planKey: updated.plan.key,
        status: updated.status,
        userId: updated.user.id
      }
    });

    return NextResponse.json(
      {
        ok: true,
        subscription: {
          id: updated.id,
          status: updated.status,
          currentPeriodStart: updated.currentPeriodStart.toISOString(),
          currentPeriodEnd: updated.currentPeriodEnd.toISOString(),
          plan: updated.plan,
          user: updated.user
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
      route: "PATCH /api/admin/subscriptions/[id]",
      fallbackMessage: "Falha ao atualizar assinatura.",
      context: {
        subscriptionId: id
      }
    });
  }
}
