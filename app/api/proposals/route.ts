import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET() {
  try {
    await requireCurrentUserForApi({} as Request);
    return NextResponse.json({ error: "Funcionalidade em implantacao." }, { status: 503 });
  } catch (error) {
    return handleApiRouteError({ error, route: "GET /api/proposals", fallbackMessage: "Falha." });
  }
}

export async function POST() {
  try {
    await requireCurrentUserForApi({} as Request);
    return NextResponse.json({ error: "Funcionalidade em implantacao." }, { status: 503 });
  } catch (error) {
    return handleApiRouteError({ error, route: "POST /api/proposals", fallbackMessage: "Falha." });
  }
}
