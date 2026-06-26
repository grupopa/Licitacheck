import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getWorkspaceByOwner, inviteMember } from "@/server/services/workspace/workspace-service";

const schema = z.object({
  email: z.string().email("E-mail inválido."),
  role: z.enum(["ADMIN", "LICITANTE", "PROPOSTA_RESPONSAVEL", "FINANCEIRO", "VIEWER"]).default("VIEWER"),
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = schema.parse(await request.json());

    const workspace = await getWorkspaceByOwner(user.id);
    if (!workspace) {
      return NextResponse.json({ ok: false, error: "Workspace não encontrado." }, { status: 404 });
    }

    const invitation = await inviteMember({
      workspaceId: workspace.id,
      email: body.email,
      role: body.role,
      invitedBy: user.id,
    });

    return NextResponse.json({ ok: true, invitation });
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/workspace/invite", fallbackMessage: "Falha ao enviar convite." });
  }
}