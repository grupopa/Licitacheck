import { NextResponse } from "next/server";

import {
  clearCurrentSessionCookie,
  destroySessionFromRequest
} from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export async function POST(request: Request) {
  try {
    await destroySessionFromRequest(request);
    await clearCurrentSessionCookie();

    return NextResponse.json(
      { ok: true },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/auth/logout",
      fallbackMessage: "Falha ao encerrar a sessão."
    });
  }
}
