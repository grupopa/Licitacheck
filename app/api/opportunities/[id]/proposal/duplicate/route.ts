import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { proposalDuplicateSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { duplicateProposalDraft } from "@/server/services/proposal-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = proposalDuplicateSchema.parse(await request.json());
    const proposal = await duplicateProposalDraft({
      userId: user.id,
      opportunityId: id,
      baseProposalId: payload.proposalId,
      variantName: payload.variantName,
      strategyNotes: payload.strategyNotes,
      draft: payload.draft
    });

    revalidatePath(`/opportunities/${id}/proposal`);
    return NextResponse.json({ ok: true, proposal });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/opportunities/[id]/proposal/duplicate",
      fallbackMessage: "Falha ao duplicar proposta.",
      context: { opportunityId: id }
    });
  }
}
