import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { proposalSaveSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getProposalWorkspace, saveProposalDraft } from "@/server/services/proposal-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const workspace = await getProposalWorkspace(user.id, id);

    return NextResponse.json({ ok: true, ...workspace });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/opportunities/[id]/proposal",
      fallbackMessage: "Falha ao carregar proposta.",
      context: { opportunityId: id }
    });
  }
}

export async function PUT(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = proposalSaveSchema.parse(await request.json());
    const proposal = await saveProposalDraft(user.id, id, payload);

    revalidatePath(`/opportunities/${id}/proposal`);
    return NextResponse.json({ ok: true, proposal });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PUT /api/opportunities/[id]/proposal",
      fallbackMessage: "Falha ao salvar rascunho da proposta.",
      context: { opportunityId: id }
    });
  }
}
