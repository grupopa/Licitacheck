import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { paymentService, CreatePaymentSchema } from "@/server/services/postwin/financial-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const body = await request.json();

    const data = CreatePaymentSchema.parse(body);
    const payment = await paymentService.create(user.id, data);

    return NextResponse.json(payment, { status: 201 });
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    if (error.name === "ZodError") {
      return NextResponse.json({ error: "Dados inválidos", details: error.errors }, { status: 400 });
    }
    console.error("[payments/POST]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
