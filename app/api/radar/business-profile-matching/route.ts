/**
 * GET /api/radar/business-profile-matching
 * PUT /api/radar/business-profile-matching
 *
 * Atualiza campos do perfil empresarial que afetam o matching de oportunidades:
 * - keywordHints: termos que queremos encontrar
 * - areasOfExpertise: áreas de atuação da empresa
 * - avoidedKeywords: termos que NÃO queremos ver nas oportunidades
 */

import { NextResponse } from "next/server";
import { z } from "zod";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { generateProfileEmbedding } from "@/server/services/embeddings/profile-embedding-pipeline";

const businessProfileMatchingSchema = z.object({
  keywordHints: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  areasOfExpertise: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
  avoidedKeywords: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
  regenerateEmbedding: z.boolean().optional().default(false),
});

type BusinessProfileMatchingInput = z.infer<typeof businessProfileMatchingSchema>;

function uniqueAndSort(values: string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const value of values) {
    const normalized = value.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    output.push(value.trim());
  }

  return output;
}

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    const profile = await prisma.userBusinessProfile.findUnique({
      where: { userId: user.id },
      select: {
        keywordHints: true,
        areasOfExpertise: true,
        avoidedKeywords: true,
        profileEmbeddingUpdatedAt: true,
      },
    });

    return NextResponse.json(
      {
        keywordHints: profile?.keywordHints ?? [],
        areasOfExpertise: profile?.areasOfExpertise ?? [],
        avoidedKeywords: profile?.avoidedKeywords ?? [],
        embeddingLastUpdated: profile?.profileEmbeddingUpdatedAt?.toISOString() ?? null,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=30, stale-while-revalidate=120",
        },
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/business-profile-matching",
      fallbackMessage: "Falha ao carregar configuracao de matching.",
    });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = businessProfileMatchingSchema.parse(await request.json());

    const updates: Record<string, unknown> = {};

    if (payload.keywordHints !== undefined) {
      updates.keywordHints = uniqueAndSort(payload.keywordHints);
    }

    if (payload.areasOfExpertise !== undefined) {
      updates.areasOfExpertise = uniqueAndSort(payload.areasOfExpertise);
    }

    if (payload.avoidedKeywords !== undefined) {
      updates.avoidedKeywords = uniqueAndSort(payload.avoidedKeywords);
    }

    if (Object.keys(updates).length === 0 && !payload.regenerateEmbedding) {
      return NextResponse.json(
        { ok: true, message: "Nenhuma alteracao a salvar." },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const profile = await prisma.userBusinessProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        cnpj: "00000000000000",
        ...updates,
      },
      update: updates,
    });

    if (payload.regenerateEmbedding) {
      void generateProfileEmbedding(user.id).catch(() => undefined);
    }

    return NextResponse.json(
      {
        ok: true,
        keywordHints: profile.keywordHints,
        areasOfExpertise: profile.areasOfExpertise,
        avoidedKeywords: profile.avoidedKeywords,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          error: "Dados invalidos.",
          details: error.issues.map((e) => ({
            field: e.path.join("."),
            message: e.message,
          })),
        },
        { status: 400 }
      );
    }

    return handleApiRouteError({
      error,
      route: "PUT /api/radar/business-profile-matching",
      fallbackMessage: "Falha ao salvar configuracao de matching.",
    });
  }
}
