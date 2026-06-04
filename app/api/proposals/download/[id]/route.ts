import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getProposalDownload } from "@/server/services/proposal-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const proposal = await getProposalDownload(user.id, id);

    if (!proposal?.pdfUrl) {
      return NextResponse.json({ error: "PDF não encontrado." }, { status: 404 });
    }

    const base64 = proposal.pdfUrl.split(",")[1] ?? "";
    const bytes = Buffer.from(base64, "base64");

    return new NextResponse(bytes, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${proposal.proposalNumber}.pdf"`,
        "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
        Pragma: "no-cache",
        Expires: "0"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/proposals/download/[id]",
      fallbackMessage: "Falha ao baixar PDF.",
      context: { proposalId: id }
    });
  }
}
