import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateCompanyProfileSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { updateAdminCompanyProfileById } from "@/server/admin/admin-control-mutation-service";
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
    const { admin } = await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const payload = adminUpdateCompanyProfileSchema.parse(await request.json());
    const updated = await updateAdminCompanyProfileById({
      profileId: id,
      companyName: payload.companyName,
      tradeName: payload.tradeName,
      primaryCnaeCode: payload.primaryCnaeCode,
      primaryCnaeDescription: payload.primaryCnaeDescription,
      secondaryCnaeCodes: payload.secondaryCnaeCodes,
      secondaryCnaeDescriptions: payload.secondaryCnaeDescriptions,
      keywordHints: payload.keywordHints
    });

    revalidatePath("/admin/empresas");
    revalidatePath("/account");
    revalidatePath("/onboarding");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "company_profile_updated_by_admin",
      resourceType: "company_profile",
      resourceId: id,
      metadata: {
        userId: updated.user.id,
        cnpj: updated.cnpj
      }
    });

    return NextResponse.json(
      {
        ok: true,
        profile: {
          id: updated.id,
          cnpj: updated.cnpj,
          companyName: updated.companyName,
          tradeName: updated.tradeName,
          primaryCnaeCode: updated.primaryCnaeCode,
          primaryCnaeDescription: updated.primaryCnaeDescription,
          secondaryCnaeCodes: updated.secondaryCnaeCodes,
          secondaryCnaeDescriptions: updated.secondaryCnaeDescriptions,
          keywordHints: updated.keywordHints,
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
      route: "PATCH /api/admin/companies/[id]",
      fallbackMessage: "Falha ao atualizar dados da empresa.",
      context: {
        companyProfileId: id
      }
    });
  }
}
