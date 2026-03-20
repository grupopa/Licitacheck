import { NextResponse } from "next/server";

import { radarSearchSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { searchRadarOpportunities } from "@/server/services/radar/radar-opportunity-service";

export async function GET(request: Request) {
  try {
    await requireCurrentUserForApi(request);

    const { searchParams } = new URL(request.url);
    const rawUfs = [
      ...searchParams.getAll("uf"),
      ...(searchParams.get("ufs") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ];
    const rawModalities = [
      ...searchParams.getAll("modality"),
      ...(searchParams.get("modalities") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ];

    const payload = radarSearchSchema.parse({
      query: searchParams.get("query") ?? undefined,
      uf: searchParams.get("uf") ?? undefined,
      ufs: rawUfs.length > 0 ? rawUfs : undefined,
      city: searchParams.get("city") ?? undefined,
      modality: searchParams.get("modality") ?? undefined,
      modalities: rawModalities.length > 0 ? rawModalities : undefined,
      daysBack: searchParams.get("daysBack") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined
    });

    const result = await searchRadarOpportunities(payload);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/opportunities",
      fallbackMessage: "Falha ao consultar oportunidades no Radar."
    });
  }
}
