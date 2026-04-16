import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateBillingSessionSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { updateAdminBillingSessionById } from "@/server/admin/admin-control-mutation-service";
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
    const { admin } = await requireAdminPermissionForApi(request, "BILLING_VIEW");
    const payload = adminUpdateBillingSessionSchema.parse(await request.json());
    const updated = await updateAdminBillingSessionById({
      sessionId: id,
      status: payload.status,
      paidAt: payload.paidAt ? new Date(payload.paidAt) : undefined
    });

    revalidatePath("/admin/financeiro");
    revalidatePath("/admin/monetizacao");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_billing_session_updated",
      resourceType: "billing_session",
      resourceId: id,
      metadata: {
        status: updated.status,
        userId: updated.user.id,
        provider: updated.provider,
        planKey: updated.planKey
      }
    });

    return NextResponse.json(
      {
        ok: true,
        session: {
          id: updated.id,
          status: updated.status,
          paidAt: updated.paidAt?.toISOString() ?? null,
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
      route: "PATCH /api/admin/billing/sessions/[id]",
      fallbackMessage: "Falha ao atualizar sessão financeira.",
      context: {
        billingSessionId: id
      }
    });
  }
}
