import { NextResponse } from "next/server";
import type { Route } from "next";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/infra/database/db";
import { checkRateLimit, getClientIdentifier, rateLimitResponse } from "@/server/infra/security/api-rate-limit";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    // Rate limiting
    const identifier = getClientIdentifier(request, user.id);
    const rateLimit = checkRateLimit(identifier, "proposals");
    if (!rateLimit.allowed) {
      return rateLimitResponse(rateLimit);
    }

    const proposals = await prisma.proposal.findMany({
      where: { userId: user.id },
      include: {
        items: { select: { id: true, unitPrice: true, quantity: true } },
        opportunity: { select: { caseName: true, agency: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });

    const data = proposals.map((p) => ({
      id: p.id,
      proposalNumber: p.proposalNumber,
      status: p.status,
      variantName: p.variantName,
      opportunityName: p.opportunity?.caseName ?? "Sem vínculo",
      agency: p.opportunity?.agency ?? null,
      totalValue: p.items.reduce(
        (sum: number, item: { unitPrice: number; quantity: number }) => sum + (Number(item.unitPrice ?? 0) * (item.quantity ?? 0)),
        0
      ),
      itemCount: p.items.length,
      updatedAt: p.updatedAt.toISOString(),
      opportunityId: p.opportunityId,
      pdfUrl: p.status !== "DRAFT" ? `/api/proposals/download/${p.id}` as Route : null,
    }));

    return NextResponse.json({ proposals: data });
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/proposals", fallbackMessage: "Falha ao listar propostas." });
  }
}
