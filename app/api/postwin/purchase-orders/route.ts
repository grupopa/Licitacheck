import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { purchaseOrderService } from "@/server/services/postwin/purchase-order-service";
import { CreatePurchaseOrderSchema, UpdatePurchaseOrderSchema } from "@/server/services/postwin/purchase-order-service";

// GET /api/postwin/purchase-orders - List purchase orders
export async function GET(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const { searchParams } = new URL(request.url);

    const supplierId = searchParams.get("supplierId") ?? undefined;
    const postWinCaseId = searchParams.get("postWinCaseId") ?? undefined;
    const status = searchParams.get("status") ?? undefined;
    const page = parseInt(searchParams.get("page") ?? "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") ?? "20", 10);

    const result = await purchaseOrderService.list(user.id, {
      supplierId,
      postWinCaseId,
      status,
      page,
      pageSize,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/postwin/purchase-orders - Create purchase order
export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const body = await request.json();

    const parsed = CreatePurchaseOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const purchaseOrder = await purchaseOrderService.create(user.id, parsed.data);
    return NextResponse.json(purchaseOrder, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "FORNECEDOR_NAO_ENCONTRADO") {
      return NextResponse.json(
        { error: "FORNECEDOR_NAO_ENCONTRADO", message: "Fornecedor não encontrado" },
        { status: 404 }
      );
    }

    if (message === "POST_WIN_CASE_NAO_ENCONTRADO") {
      return NextResponse.json(
        { error: "POST_WIN_CASE_NAO_ENCONTRADO", message: "Caso pós-vitória não encontrado" },
        { status: 404 }
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
