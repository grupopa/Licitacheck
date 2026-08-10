import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import {
  invoiceService,
  receivableService,
  operationalCostService,
  CreateInvoiceSchema,
  UpdateInvoiceSchema,
  CreateReceivableSchema,
  CreateOperationalCostSchema,
} from "@/server/services/postwin/financial-service";

// ─── Invoices ──────────────────────────────────────────────────────────────────

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const { searchParams } = new URL(request.url);

    const result = await invoiceService.list(user.id, {
      postWinCaseId: searchParams.get("postWinCaseId") ?? undefined,
      status: searchParams.get("status") as any,
      limit: searchParams.get("limit") ? Number(searchParams.get("limit")) : undefined,
      offset: searchParams.get("offset") ? Number(searchParams.get("offset")) : undefined,
    });

    return NextResponse.json(result);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[invoices/GET]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi();
    const body = await request.json();

    const data = CreateInvoiceSchema.parse(body);
    const invoice = await invoiceService.create(user.id, data);

    return NextResponse.json(invoice, { status: 201 });
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    if (error.name === "ZodError") {
      return NextResponse.json({ error: "Dados inválidos", details: error.errors }, { status: 400 });
    }
    console.error("[invoices/POST]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}
