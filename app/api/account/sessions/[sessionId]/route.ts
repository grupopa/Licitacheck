import { NextResponse } from "next/server";

import {
  clearCurrentSessionCookie,
  listAccountSessions,
  requireCurrentUserForApi,
  revokeAccountSession
} from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    sessionId: string;
  }>;
};

export async function DELETE(request: Request, { params }: Params) {
  const { sessionId } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const revokeResult = await revokeAccountSession({
      userId: user.id,
      sessionId,
      request
    });
    if (revokeResult.revokedCurrent) {
      await clearCurrentSessionCookie();
      return NextResponse.json(
        {
          ok: true,
          revokedCurrent: true,
          sessions: []
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    const sessions = await listAccountSessions({
      userId: user.id,
      request
    });

    return NextResponse.json(
      {
        ok: true,
        revokedCurrent: false,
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
      route: "DELETE /api/account/sessions/[sessionId]",
      fallbackMessage: "Falha ao encerrar sessao selecionada.",
      context: {
        sessionId
      }
    });
  }
}
