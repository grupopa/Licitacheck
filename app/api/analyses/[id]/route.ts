import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/infra/database/db";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;
    const analysis = await prisma.analysis.findFirst({
      where: { id, userId: user.id },
      include: {
        companyCheck: true,
        analysisSnapshots: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        editalFiles: true,
      },
    });

    if (!analysis) {
      return NextResponse.json({ error: "Análise não encontrada." }, { status: 404 });
    }

    return NextResponse.json(analysis);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/analyses/[id]",
      fallbackMessage: "Falha ao carregar análise."
    });
  }
}
