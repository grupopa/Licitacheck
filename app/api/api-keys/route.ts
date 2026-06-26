import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createApiKey, listApiKeys, type ApiKeyScope } from "@/server/services/api-keys";
import { prisma } from "@/server/db";

const createSchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.string()).min(1),
  rateLimitPerMin: z.number().int().min(1).max(1000).optional(),
  expiresAt: z.string().datetime().optional(),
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

    const keys = await listApiKeys(workspace.id);
    return NextResponse.json({ ok: true, keys });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/api-keys",
      fallbackMessage: "Falha ao listar API keys.",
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

    const result = await createApiKey({
      workspaceId: workspace.id,
      name: body.name,
      scopes: body.scopes as ApiKeyScope[],
      rateLimitPerMin: body.rateLimitPerMin,
      expiresAt: body.expiresAt ? new Date(body.expiresAt) : undefined,
    });

    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/api-keys",
      fallbackMessage: "Falha ao criar API key.",
    });
  }
}
