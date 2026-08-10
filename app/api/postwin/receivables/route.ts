import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { receivableService, CreateReceivableSchema } from "@/server/services/postwin/financial-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const { searchParams } = new URL(request.url);

    const result = await receivableService.list(user.id, {
      postWinCaseId: searchParams.get("postWinCaseId") ?? undefined,
      invoiceId: searchParams.get("invoiceId") ?? undefined,
      status: searchParams.get("status") as any,
      overdue: searchParams.get("overdue") === "true",
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : undefined,
      offset: searchParams.get("offset") ? Number(searchParams.get("offset")) : undefined,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[receivables/GET]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const body = await request.json();

    const data = CreateReceivableSchema.parse(body);
    const receivable = await receivableService.create(user.id, data);

    return NextResponse.json(receivable, { status: 201 });
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    if (error.name === "ZodError") {
      return NextResponse.json({ error: "Dados inválidos", details: error.errors }, { status: 400 });
    }
    console.error("[receivables/POST]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
