import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { computeCnaeScore, inferCnaeFromText } from "@/server/services/radar/cnae-scoring-service";
import type { CnaeProfile, CnaeMatchInput } from "@/server/services/radar/cnae-scoring-service";

const cnaeScoreSchema = z.object({
  profile: z.object({
    primaryCode: z.string().min(4).max(10),
    secondaryCodes: z.array(z.string().min(4).max(10)).default([])
  }),
  editalCnaeCodes: z.array(z.string()).default([]),
  objectText: z.string().default("")
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = cnaeScoreSchema.parse(await request.json());

    const profile: CnaeProfile = {
      primaryCode: body.profile.primaryCode,
      secondaryCodes: body.profile.secondaryCodes
    };

    const input: CnaeMatchInput = {
      editalCnaeCodes: body.editalCnaeCodes,
      objectText: body.objectText
    };

    const result = computeCnaeScore(profile, input);
    const inferredCnaes = inferCnaeFromText(body.objectText);

    return NextResponse.json({
      ...result,
      inferredCnaes,
      userId: user.id
    }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/radar/cnae-score",
      fallbackMessage: "Falha ao calcular scoring CNAE."
    });
  }
}
