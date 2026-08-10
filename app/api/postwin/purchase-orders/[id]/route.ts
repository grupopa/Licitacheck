import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { purchaseOrderService } from "@/server/services/postwin/purchase-order-service";
import { UpdatePurchaseOrderSchema } from "@/server/services/postwin/purchase-order-service";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/postwin/purchase-orders/[id] - Get purchase order
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await requireCurrentUser();
    const { id } = await params;

    const purchaseOrder = await purchaseOrderService.getById(user.id, id);
    return NextResponse.json(purchaseOrder);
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

// PUT /api/postwin/purchase-orders/[id] - Update purchase order
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await requireCurrentUser();
    const { id } = await params;
    const body = await request.json();

    const parsed = UpdatePurchaseOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const purchaseOrder = await purchaseOrderService.update(user.id, id, parsed.data);
    return NextResponse.json(purchaseOrder);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "PURCHASE_ORDER_NAO_ENCONTRADO") {
      return NextResponse.json(
        { error: "PURCHASE_ORDER_NAO_ENCONTRADO" },
        { status: 404 }
      );
    }

    if (message === "PURCHASE_ORDER_IMUTAVEL") {
      return NextResponse.json(
        { error: "PURCHASE_ORDER_IMUTAVEL", message: "Não é possível alterar este pedido" },
        { status: 409 }
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/postwin/purchase-orders/[id] - Cancel purchase order
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await requireCurrentUser();
    const { id } = await params;

    const purchaseOrder = await purchaseOrderService.cancel(user.id, id);
    return NextResponse.json(purchaseOrder);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "PURCHASE_ORDER_NAO_ENCONTRADO") {
      return NextResponse.json(
        { error: "PURCHASE_ORDER_NAO_ENCONTRADO" },
        { status: 404 }
      );
    }

    if (message === "JA_CANCELADO") {
      return NextResponse.json(
        { error: "JA_CANCELADO", message: "Pedido já está cancelado" },
        { status: 409 }
      );
    }

    if (message === "CANCELAMENTO_NAO_PERMITIDO") {
      return NextResponse.json(
        { error: "CANCELAMENTO_NAO_PERMITIDO", message: "Não é possível cancelar este pedido" },
        { status: 409 }
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
