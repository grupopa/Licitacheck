import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getWorkspaceByOwner, updateMemberRole, removeMember } from "@/server/services/workspace/workspace-service";

const patchSchema = z.object({
  userId: z.string().min(1),
  role: z.enum(["OWNER", "ADMIN", "LICITANTE", "PROPOSTA_RESPONSAVEL", "FINANCEIRO", "VIEWER"]),
});

export async function PATCH(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = patchSchema.parse(await request.json());

    const workspace = await getWorkspaceByOwner(user.id);
    if (!workspace) {
      return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
    }

    const member = await updateMemberRole({
      workspaceId: workspace.id,
      userId: body.userId,
      role: body.role,
    });

    return NextResponse.json({ ok: true, member });
  } catch (error) {
    return handleApiRouteError({ error, route: "PATCH /api/workspace/members", fallbackMessage: "Falha ao atualizar membro." });
  }
}

const deleteSchema = z.object({ userId: z.string().min(1) });

export async function DELETE(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("userId");

    if (!userId) {
      return NextResponse.json({ ok: false, error: "userId é obrigatório." }, { status: 400 });
    }

    const workspace = await getWorkspaceByOwner(user.id);
    if (!workspace) {
      return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
    }

    await removeMember({ workspaceId: workspace.id, userId });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({ error, route: "DELETE /api/workspace/members", fallbackMessage: "Falha ao remover membro." });
  }
}