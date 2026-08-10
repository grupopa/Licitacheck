import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { contractDeliveryService } from "@/server/services/postwin/contract-delivery-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const { searchParams } = new URL(request.url);
    const postWinCaseId = searchParams.get("postWinCaseId");

    if (!postWinCaseId) {
      return NextResponse.json({ error: "postWinCaseId é obrigatório" }, { status: 400 });
    }

    const summary = await contractDeliveryService.getExecutionSummary(user.id, postWinCaseId);
    return NextResponse.json(summary);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[deliveries/execution-summary/GET]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
