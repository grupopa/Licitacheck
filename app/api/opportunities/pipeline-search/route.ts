import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { interpretSmartSearchQuery } from "@/server/services/ai/pipeline-chat-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request) {
  try {
    await requireCurrentUserForApi(request);
    const url = new URL(request.url);
    const query = url.searchParams.get("query") ?? "";

    if (query.trim().length < 3) {
      return NextResponse.json(
        { error: "Query deve ter pelo menos 3 caracteres." },
        { status: 400 }
      );
    }

    const filters = await interpretSmartSearchQuery(query);
    return NextResponse.json({ filters });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/opportunities/pipeline-search",
      fallbackMessage: "Falha ao processar busca inteligente."
    });
  }
}
