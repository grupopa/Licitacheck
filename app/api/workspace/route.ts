import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getWorkspaceByOwner, listMembers } from "@/server/services/workspace/workspace-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const workspace = await getWorkspaceByOwner(user.id);
    if (!workspace) {
      return NextResponse.json({ ok: true, workspace: null, members: [] });
    }
    const members = await listMembers(workspace.id);
    return NextResponse.json({ ok: true, workspace, members });
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/workspace", fallbackMessage: "Falha ao carregar workspace." });
  }
}