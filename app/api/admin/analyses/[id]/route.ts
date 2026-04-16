import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateAnalysisSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import {
  deleteAdminAnalysisById,
  updateAdminAnalysisById
} from "@/server/admin/admin-control-mutation-service";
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
    const payload = adminUpdateAnalysisSchema.parse(await request.json());
    const updated = await updateAdminAnalysisById({
      analysisId: id,
      status: payload.status,
      overallRisk: payload.overallRisk,
      opportunityPipelineStage: payload.opportunityPipelineStage
    });

    revalidatePath("/admin/editais");
    revalidatePath("/admin/analises-ia");
    revalidatePath("/dashboard");
    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/opportunities/${id}`);

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_analysis_updated",
      resourceType: "analysis",
      resourceId: id,
      metadata: {
        status: updated.status,
        overallRisk: updated.overallRisk,
        stage: updated.opportunityPipelineStage
      }
    });

    return NextResponse.json(
      {
        ok: true,
        analysis: {
          ...updated,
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
      route: "PATCH /api/admin/analyses/[id]",
      fallbackMessage: "Falha ao atualizar análise.",
      context: {
        analysisId: id
      }
    });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const removed = await deleteAdminAnalysisById({
      analysisId: id
    });

    revalidatePath("/admin/editais");
    revalidatePath("/admin/analises-ia");
    revalidatePath("/dashboard");
    revalidatePath("/analyses");
    revalidatePath("/opportunities");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_analysis_deleted",
      resourceType: "analysis",
      resourceId: id,
      metadata: {
        kind: removed.kind,
        caseName: removed.caseName,
        userId: removed.userId
      }
    });

    return NextResponse.json(
      {
        ok: true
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
      route: "DELETE /api/admin/analyses/[id]",
      fallbackMessage: "Falha ao excluir análise.",
      context: {
        analysisId: id
      }
    });
  }
}
