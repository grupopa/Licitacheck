import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { markAllUserNotificationsAsRead } from "@/server/services/notifications/user-notification-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const result = await markAllUserNotificationsAsRead(user.id);

    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/notifications/mark-all-read",
      fallbackMessage: "Falha ao marcar notificacoes como lidas."
    });
  }
}
