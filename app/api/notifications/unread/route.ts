import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getUserUnreadNotificationCount } from "@/server/services/notifications/user-notification-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const unreadCount = await getUserUnreadNotificationCount(user.id);

    return NextResponse.json(
      {
        unreadCount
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
      route: "GET /api/notifications/unread",
      fallbackMessage: "Falha ao carregar notificacoes nao lidas."
    });
  }
}
