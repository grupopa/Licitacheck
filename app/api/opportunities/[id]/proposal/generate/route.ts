import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { proposalSaveSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { generateProposalPdf } from "@/server/services/proposal-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = proposalSaveSchema.parse(await request.json());
    const proposal = await generateProposalPdf(user.id, id, payload);

    revalidatePath(`/opportunities/${id}/proposal`);
    return NextResponse.json({ ok: true, proposal });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/opportunities/[id]/proposal/generate",
      fallbackMessage: "Falha ao gerar PDF da proposta.",
      context: { opportunityId: id }
    });
  }
}
