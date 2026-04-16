import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { rerunAdminAnalysisById } from "@/server/admin/admin-control-mutation-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const reran = await rerunAdminAnalysisById({
      analysisId: id
    });

    revalidatePath("/admin/editais");
    revalidatePath("/admin/analises-ia");
    revalidatePath("/dashboard");
    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/analyses/${id}/report`);
    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_analysis_rerun",
      resourceType: "analysis",
      resourceId: id,
      metadata: {
        kind: reran.kind,
        caseName: reran.caseName,
        userId: reran.userId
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
      route: "POST /api/admin/analyses/[id]/rerun",
      fallbackMessage: "Falha ao reprocessar análise.",
      context: {
        analysisId: id
      }
    });
  }
}
