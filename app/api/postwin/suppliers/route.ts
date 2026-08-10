import { NextRequest, NextResponse } from "next/server";
import { requireCurrentUser } from "@/lib/auth";
import { supplierService } from "@/server/services/postwin/supplier-service";
import { CreateSupplierSchema, UpdateSupplierSchema } from "@/server/services/postwin/supplier-service";

// GET /api/postwin/suppliers - List suppliers
export async function GET(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const { searchParams } = new URL(request.url);

    const search = searchParams.get("search") ?? undefined;
    const isActive = searchParams.get("isActive");
    const page = parseInt(searchParams.get("page") ?? "1", 10);
    const pageSize = parseInt(searchParams.get("pageSize") ?? "20", 10);

    const result = await supplierService.list(user.id, {
      search,
      isActive: isActive === "true" ? true : isActive === "false" ? false : undefined,
      page,
      pageSize,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/postwin/suppliers - Create supplier
export async function POST(request: NextRequest) {
  try {
    const user = await requireCurrentUser();
    const body = await request.json();

    const parsed = CreateSupplierSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const supplier = await supplierService.create(user.id, parsed.data);
    return NextResponse.json(supplier, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_ERROR";

    if (message === "FORNECEDOR_DUPLICADO") {
      return NextResponse.json(
        { error: "FORNECEDOR_DUPLICADO", message: "Já existe fornecedor com este CNPJ" },
        { status: 409 }
      );
    }

    return NextResponse.json({ error: message }, { status: 500 });
  }
}
