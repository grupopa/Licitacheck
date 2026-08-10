import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { contractDeliveryService } from "@/server/services/postwin/contract-delivery-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const { searchParams } = new URL(request.url);
    const supplyOrderId = searchParams.get("supplyOrderId");

    if (!supplyOrderId) {
      return NextResponse.json({ error: "supplyOrderId é obrigatório" }, { status: 400 });
    }

    const balance = await contractDeliveryService.getDeliveryBalance(user.id, supplyOrderId);
    return NextResponse.json({ balances: balance });
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[deliveries/balance/GET]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
