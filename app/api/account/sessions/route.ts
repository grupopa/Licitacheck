import { NextResponse } from "next/server";

import {
  clearCurrentSessionCookie,
  listAccountSessions,
  requireCurrentUserForApi,
  revokeOtherAccountSessions
} from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const sessions = await listAccountSessions({
      userId: user.id,
      request
    });

    return NextResponse.json(
      {
        sessions
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/account/sessions",
      fallbackMessage: "Falha ao carregar sessoes ativas da conta."
    });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const result = await revokeOtherAccountSessions({
      userId: user.id,
      request
    });

    const remainingSessions = await listAccountSessions({
      userId: user.id,
      request
    });
    const hasCurrentSession = remainingSessions.some((session) => session.isCurrent);
    if (!hasCurrentSession) {
      await clearCurrentSessionCookie();
    }

    return NextResponse.json(
      {
        ok: true,
        revokedCount: result.revokedCount,
        sessions: remainingSessions
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "DELETE /api/account/sessions",
      fallbackMessage: "Falha ao encerrar outras sessoes da conta."
    });
  }
}
