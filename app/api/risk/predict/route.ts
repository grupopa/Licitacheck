import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { predictRisk, extractFeatures } from "@/server/services/risk/predictive-risk-engine";
import type { OpportunityFeatureSource } from "@/server/services/risk/predictive-risk-engine";

const predictRequestSchema = z.object({
  closingAt: z.string().nullable().optional().default(null),
  publishedAt: z.string().nullable().optional().default(null),
  totalItems: z.number().int().min(0).default(0),
  attachmentCount: z.number().int().min(0).default(0),
  hasTermoReferencia: z.boolean().default(false),
  editalPageCount: z.number().int().nullable().optional().default(null),
  requirements: z.array(z.object({
    category: z.string().optional(),
    text: z.string().optional()
  })).default([]),
  objectText: z.string().default(""),
  competitionLevel: z.enum(["LOW", "MEDIUM", "HIGH"]).nullable().optional().default(null),
  estimatedValueCents: z.number().int().nullable().optional().default(null),
  participantCount: z.number().int().nullable().optional().default(null),
  clarificationCount: z.number().int().min(0).default(0),
  impugnationCount: z.number().int().min(0).default(0),
  modalidade: z.string().nullable().optional().default(null),
  criterioJulgamento: z.string().nullable().optional().default(null),
  isRegistroPreco: z.boolean().default(false),
  isExclusivaME: z.boolean().default(false),
  orgaoEsfera: z.enum(["FEDERAL", "ESTADUAL", "MUNICIPAL"]).nullable().optional().default(null),
  orgaoUF: z.string().nullable().optional().default(null),
  orgaoHistoricoAtrasos: z.number().nullable().optional().default(null),
  orgaoHistoricoImpugnacoes: z.number().nullable().optional().default(null),
  orgaoHistoricoRescisoes: z.number().nullable().optional().default(null),
  fornecedorHistoricoAtrasos: z.number().nullable().optional().default(null)
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = predictRequestSchema.parse(await request.json());

    const source: OpportunityFeatureSource = {
      closingAt: body.closingAt,
      publishedAt: body.publishedAt,
      totalItems: body.totalItems,
      attachmentCount: body.attachmentCount,
      hasTermoReferencia: body.hasTermoReferencia,
      editalPageCount: body.editalPageCount,
      requirements: body.requirements,
      objectText: body.objectText,
      competitionLevel: body.competitionLevel ?? null,
      estimatedValueCents: body.estimatedValueCents ?? null,
      participantCount: body.participantCount ?? null,
      clarificationCount: body.clarificationCount,
      impugnationCount: body.impugnationCount,
      modalidade: body.modalidade ?? null,
      criterioJulgamento: body.criterioJulgamento ?? null,
      isRegistroPreco: body.isRegistroPreco,
      isExclusivaME: body.isExclusivaME,
      orgaoEsfera: body.orgaoEsfera ?? null,
      orgaoUF: body.orgaoUF ?? null,
      orgaoHistoricoAtrasos: body.orgaoHistoricoAtrasos ?? null,
      orgaoHistoricoImpugnacoes: body.orgaoHistoricoImpugnacoes ?? null,
      orgaoHistoricoRescisoes: body.orgaoHistoricoRescisoes ?? null,
      fornecedorHistoricoAtrasos: body.fornecedorHistoricoAtrasos ?? null
    };

    const features = extractFeatures(source);
    const prediction = predictRisk(features);

    return NextResponse.json({
      prediction,
      features,
      userId: user.id
    }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/risk/predict",
      fallbackMessage: "Falha ao gerar predição de risco."
    });
  }
}
