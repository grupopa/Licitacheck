import { NextResponse } from "next/server";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { invoiceService, UpdateInvoiceSchema } from "@/server/services/postwin/financial-service";

type RouteParams = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: RouteParams) {
  try {
    const user = await requireCurrentUserForApi();
    const { id } = await params;

    const invoice = await invoiceService.getById(user.id, id);
    return NextResponse.json(invoice);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[invoices/[id]/GET]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const user = await requireCurrentUserForApi();
    const { id } = await params;
    const body = await request.json();

    const data = UpdateInvoiceSchema.parse(body);
    const invoice = await invoiceService.getById(user.id, id);

    // Issue if not already issued
    if (invoice.status === "DRAFT") {
      const updated = await prisma.invoice.update({
        where: { id },
        data: {
          invoiceNumber: data.invoiceNumber ?? invoice.invoiceNumber,
          series: data.series ?? invoice.series,
          issuedAt: data.issuedAt ? new Date(data.issuedAt) : invoice.issuedAt,
          dueDate: data.dueDate ? new Date(data.dueDate) : invoice.dueDate,
          subtotalCents: data.subtotalCents ?? invoice.subtotalCents,
          taxCents: data.taxCents ?? invoice.taxCents,
          discountCents: data.discountCents ?? invoice.discountCents,
          totalCents: data.subtotalCents !== undefined
            ? data.subtotalCents + (data.taxCents ?? invoice.taxCents) - (data.discountCents ?? invoice.discountCents)
            : invoice.totalCents,
          externalReference: data.externalReference ?? invoice.externalReference,
          documentUrl: data.documentUrl ?? invoice.documentUrl,
          notes: data.notes ?? invoice.notes,
        },
        include: { items: true },
      });
      return NextResponse.json(updated);
    }

    return NextResponse.json(invoice);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    if (error.name === "ZodError") {
      return NextResponse.json({ error: "Dados inválidos", details: error.errors }, { status: 400 });
    }
    console.error("[invoices/[id]/PATCH]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: RouteParams) {
  try {
    const user = await requireCurrentUserForApi();
    const { id } = await params;

    const invoice = await invoiceService.cancel(user.id, id);
    return NextResponse.json(invoice);
  } catch (error: any) {
    if (error.statusCode) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.statusCode });
    }
    console.error("[invoices/[id]/DELETE]", error);
    return NextResponse.json({ error: "Erro interno" }, { status: 500 });
  }
}

import { prisma } from "@/server/infra/database/db";
