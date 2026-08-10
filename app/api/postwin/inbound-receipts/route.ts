import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { inboundReceiptService } from "@/server/services/postwin/inbound-receipt-service";
import { CreateInboundReceiptSchema } from "@/server/services/postwin/inbound-receipt-service";

// GET /api/postwin/inbound-receipts - List receipts by purchase order
export async function GET(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const { searchParams } = new URL(request.url);

    const purchaseOrderId = searchParams.get("purchaseOrderId");
    if (!purchaseOrderId) {
      return NextResponse.json(
        { error: "purchaseOrderId é obrigatório" },
        { status: 400 }
      );
    }

    const page = parseInt(searchParams.get("page") ?? "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") ?? "20", 10);

    const result = await inboundReceiptService.listByPurchaseOrder(
      user.id,
      purchaseOrderId,
      { page, pageSize }
    );

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "PURCHASE_ORDER_NAO_ENCONTRADO") {
      return NextResponse.json(
        { error: "PURCHASE_ORDER_NAO_ENCONTRADO" },
        { status: 404 }
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/postwin/inbound-receipts - Create inbound receipt
export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const body = await request.json();

    const parsed = CreateInboundReceiptSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const receipt = await inboundReceiptService.create(user.id, parsed.data);
    return NextResponse.json(receipt, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "PURCHASE_ORDER_NAO_ENCONTRADO") {
      return NextResponse.json(
        { error: "PURCHASE_ORDER_NAO_ENCONTRADO" },
        { status: 404 }
      );
    }

    if (message === "PURCHASE_ORDER_CANCELADO") {
      return NextResponse.json(
        { error: "PURCHASE_ORDER_CANCELADO", message: "Não é possível receber mercadorias de pedido cancelado" },
        { status: 409 }
      );
    }

    if (message.startsWith("QUANTIDADE_EXCEDE")) {
      return NextResponse.json(
        { error: "QUANTIDADE_EXCEDE_COMPRADO", message: "Quantidade recebida excede quantidade comprada" },
        { status: 409 }
      );
    }

    if (message.startsWith("ITEM_NAO_ENCONTRADO")) {
      return NextResponse.json(
        { error: message },
        { status: 404 }
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
