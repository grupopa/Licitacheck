import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdatePlanSchema } from "@/lib/validators";
import { requireCurrentAdminForApi } from "@/server/auth/session";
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
    await requireCurrentAdminForApi(request);
    const payload = adminUpdatePlanSchema.omit({ id: true }).parse(await request.json());
    await updatePlanById(id, payload);

    revalidatePath("/");
    revalidatePath("/pricing");
    revalidatePath("/admin");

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
