import { NextResponse } from "next/server";

import { BRAZIL_STATES } from "@/lib/brazil-geo";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET() {
  try {
    return NextResponse.json(
      {
        states: BRAZIL_STATES
      },
      {
        headers: {
          "Cache-Control": "public, max-age=604800, stale-while-revalidate=2592000"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/locations/states",
      fallbackMessage: "Falha ao carregar estados."
    });
  }
}
