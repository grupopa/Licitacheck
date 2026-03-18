import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateUserSchema } from "@/lib/validators";
import { requireCurrentAdminForApi } from "@/server/auth/session";
import { updateUserAccess } from "@/server/admin/admin-service";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    userId: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { userId } = await params;

  try {
    await requireCurrentAdminForApi(request);
    const payload = adminUpdateUserSchema.parse(await request.json());
    await updateUserAccess({
      userId,
      role: payload.role,
      planKey: payload.planKey
    });

    revalidatePath("/admin");
    revalidatePath("/dashboard");

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/admin/users/[userId]",
      fallbackMessage: "Falha ao atualizar o usuário.",
      context: {
        userId
      }
    });
  }
}
