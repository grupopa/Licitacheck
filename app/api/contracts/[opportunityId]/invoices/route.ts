import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/db";
import { createInvoice, listInvoices, markInvoiceIssued, markInvoicePaid } from "@/server/services/contract/invoice-service";

type Params = { params: Promise<{ opportunityId: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(_request);
    const { opportunityId } = await params;
    const contract = await prisma.contract.findUnique({ where: { opportunityId } });
    if (!contract || contract.userId !== user.id) {
      return NextResponse.json({ ok: true, invoices: [] });
    }
    const invoices = await listInvoices({ userId: user.id, contractId: contract.id });
    return NextResponse.json({ ok: true, invoices });
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/contracts/[opportunityId]/invoices", fallbackMessage: "Falha ao listar notas fiscais." });
  }
}

const createSchema = z.object({
  invoiceNumber: z.string().optional(),
  invoiceDate: z.string().optional(),
  valueCents: z.number().int().positive(),
  description: z.string().optional(),
  nfseNumber: z.string().optional(),
  nfeNumber: z.string().optional(),
});

export async function POST(request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { opportunityId } = await params;
    const body = createSchema.parse(await request.json());

    const contract = await prisma.contract.findUnique({ where: { opportunityId } });
    if (!contract || contract.userId !== user.id) {
      return NextResponse.json({ ok: false, error: "Contrato não encontrado." }, { status: 404 });
    }

    const invoice = await createInvoice({ ...body, userId: user.id, contractId: contract.id });
    return NextResponse.json({ ok: true, invoice });
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/contracts/[opportunityId]/invoices", fallbackMessage: "Falha ao criar nota fiscal." });
  }
}

const patchSchema = z.object({
  invoiceId: z.string().min(1),
  action: z.enum(["issue", "paid"]),
  nfseNumber: z.string().optional(),
  nfeNumber: z.string().optional(),
});

export async function PATCH(request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = patchSchema.parse(await request.json());

    if (body.action === "issue") {
      const invoice = await markInvoiceIssued({
        userId: user.id,
        invoiceId: body.invoiceId,
        nfseNumber: body.nfseNumber,
        nfeNumber: body.nfeNumber,
      });
      return NextResponse.json({ ok: true, invoice });
    }

    if (body.action === "paid") {
      const invoice = await markInvoicePaid({ userId: user.id, invoiceId: body.invoiceId });
      return NextResponse.json({ ok: true, invoice });
    }

    return NextResponse.json({ ok: false, error: "Ação inválida." }, { status: 400 });
  } catch (error) {
    return handleApiRouteError({ error, route: "PATCH /api/contracts/[opportunityId]/invoices", fallbackMessage: "Falha ao atualizar nota fiscal." });
  }
}
