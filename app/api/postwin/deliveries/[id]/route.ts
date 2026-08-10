import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import {
  contractDeliveryService,
  UpdateDeliveryStatusSchema,
} from "@/server/services/postwin/contract-delivery-service";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: RouteParams) {
  try {
    const user = await requireCurrentUserForApi();
    const { id } = await params;

    const delivery = await contractDeliveryService.getById(user.id, id);
    return NextResponse.json(delivery);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[deliveries/[id]/GET]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const user = await requireCurrentUserForApi();
    const { id } = await params;
    const body = await request.json();

    const data = UpdateDeliveryStatusSchema.parse(body);
    const delivery = await contractDeliveryService.updateStatus(user.id, id, data);

    return NextResponse.json(delivery);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    if (error.name === "ZodError") {
      return NextResponse.json({ error: "Dados inválidos", details: error.errors }, { status: 400 });
    }
    console.error("[deliveries/[id]/PATCH]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const user = await requireCurrentUserForApi();
    const { id } = await params;

    const result = await contractDeliveryService.delete(user.id, id);
    return NextResponse.json(result);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[deliveries/[id]/DELETE]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
