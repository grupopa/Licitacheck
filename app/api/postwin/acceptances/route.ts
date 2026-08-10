import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { acceptanceService, CreateAcceptanceSchema } from "@/server/services/postwin/contract-delivery-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const body = await request.json();

    const data = CreateAcceptanceSchema.parse(body);
    const acceptance = await acceptanceService.create(user.id, data);

    return NextResponse.json(acceptance, { status: 201 });
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    if (error.name === "ZodError") {
      return NextResponse.json({ error: "Dados inválidos", details: error.errors }, { status: 400 });
    }
    console.error("[acceptances/POST]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
