import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { inboundReceiptService } from "@/server/services/postwin/inbound-receipt-service";

interface RouteParams {
  params: Promise<{ id: string }>;
}

// GET /api/postwin/inbound-receipts/[id] - Get receipt
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await requireCurrentUser();
    const { id } = await params;

    const receipt = await inboundReceiptService.getById(user.id, id);
    return NextResponse.json(receipt);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "RECEIPT_NAO_ENCONTRADO") {
      return NextResponse.json(
        { error: "RECEIPT_NAO_ENCONTRADO" },
        { status: 404 }
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/postwin/inbound-receipts/[id] - Void receipt
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const user = await requireCurrentUser();
    const { id } = await params;

    const receipt = await inboundReceiptService.void(user.id, id);
    return NextResponse.json(receipt);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "RECEIPT_NAO_ENCONTRADO") {
      return NextResponse.json(
        { error: "RECEIPT_NAO_ENCONTRADO" },
        { status: 404 }
      );
    }

    if (message === "JA_VOIDADO") {
      return NextResponse.json(
        { error: "JA_VOIDADO", message: "Este recebimento já foi anulado" },
        { status: 409 }
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
