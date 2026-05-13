import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  getOrProvisionAiLabKey,
  searchAiLabKnowledge
} from "@/server/services/ai/ai-lab-client";

const searchSchema = z.object({
  query: z.string().trim().min(3).max(400),
  limit: z.number().int().min(1).max(10).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = searchSchema.parse(await request.json());

    const apiKey = await getOrProvisionAiLabKey({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      plan: user.subscription.plan.key,
      currentKey: user.aiLabApiKey ?? null,
    });

    if (!apiKey) {
      return NextResponse.json({ results: [], warning: "Chave server-to-server do AI LAB não configurada." });
    }

    const results = await searchAiLabKnowledge({ apiKey, query: body.query, limit: body.limit });
    return NextResponse.json({ results });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/ai-lab/search",
      fallbackMessage: "Falha ao buscar na base jurídica.",
    });
  }
}
