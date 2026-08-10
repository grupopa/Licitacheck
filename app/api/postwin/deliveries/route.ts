import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import {
  contractDeliveryService,
  CreateDeliverySchema,
  UpdateDeliveryStatusSchema,
} from "@/server/services/postwin/contract-delivery-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const { searchParams } = new URL(request.url);

    const postWinCaseId = searchParams.get("postWinCaseId") ?? undefined;
    const supplyOrderId = searchParams.get("supplyOrderId") ?? undefined;
    const status = searchParams.get("status") ?? undefined;
    const limit = searchParams.get("limit") ? Number(searchParams.get("limit")) : undefined;
    const offset = searchParams.get("offset") ? Number(searchParams.get("offset")) : undefined;

    const result = await contractDeliveryService.list(user.id, {
      postWinCaseId,
      supplyOrderId,
      status: status as any,
      limit,
      offset,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[deliveries/GET]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const body = await request.json();

    const data = CreateDeliverySchema.parse(body);
    const delivery = await contractDeliveryService.create(user.id, data);

    return NextResponse.json(delivery, { status: 201 });
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    if (error.name === "ZodError") {
      return NextResponse.json({ error: "Dados inválidos", details: error.errors }, { status: 400 });
    }
    console.error("[deliveries/POST]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
