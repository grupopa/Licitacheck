import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createSupplier, listSuppliers } from "@/server/services/marketplace";
import { prisma } from "@/server/db";

const createSchema = z.object({
  name: z.string().min(1).max(200),
  cnpj: z.string().optional(),
  description: z.string().optional(),
  website: z.string().url().optional(),
  logoUrl: z.string().url().optional(),
  categories: z.array(z.string()).optional(),
});

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const workspace = await prisma.workspace.findFirst({
      where: { ownerId: user.id },
      select: { id: true },
    });

    if (!workspace) {
      return NextResponse.json({ error: "Workspace não encontrado." }, { status: 404 });
    }

    const suppliers = await listSuppliers(workspace.id);
    return NextResponse.json({ ok: true, suppliers });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/marketplace/suppliers",
      fallbackMessage: "Falha ao listar fornecedores.",
    });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const workspace = await prisma.workspace.findFirst({
      where: { ownerId: user.id },
      select: { id: true },
    });

    if (!workspace) {
      return NextResponse.json({ error: "Workspace não encontrado." }, { status: 404 });
    }

    const body = createSchema.parse(await request.json());
    const supplier = await createSupplier({ ...body, workspaceId: workspace.id });

    return NextResponse.json({ ok: true, supplier }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/marketplace/suppliers",
      fallbackMessage: "Falha ao criar fornecedor.",
    });
  }
}
