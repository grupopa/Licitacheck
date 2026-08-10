import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { financialResultService } from "@/server/services/postwin/financial-result-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const { searchParams } = new URL(request.url);
    const postWinCaseId = searchParams.get("postWinCaseId");

    if (postWinCaseId) {
      const summary = await financialResultService.getFinancialSummary(user.id, postWinCaseId);
      return NextResponse.json(summary);
    }

    // Command Center signals
    const signals = await financialResultService.getCommandCenterSignals(user.id);
    return NextResponse.json(signals);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[financial-summary/GET]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
