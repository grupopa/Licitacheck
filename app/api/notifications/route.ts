import { NextResponse } from "next/server";

import { notificationsQuerySchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logSlowApiRoute } from "@/server/http/timing";
import { listUserNotifications } from "@/server/services/notifications/user-notification-service";

export async function GET(request: Request) {
  const startedAt = Date.now();
  try {
    const user = await requireCurrentUserForApi(request);
    const url = new URL(request.url);
    const parsed = notificationsQuerySchema.parse({
      page: url.searchParams.get("page") ?? "1",
      pageSize: url.searchParams.get("pageSize") ?? "20"
    });
    const result = await listUserNotifications({
      userId: user.id,
      page: parsed.page,
      pageSize: parsed.pageSize
    });

    logSlowApiRoute("GET /api/notifications", startedAt, {
      page: parsed.page,
      pageSize: parsed.pageSize
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    logSlowApiRoute("GET /api/notifications", startedAt, { failed: true });
    return handleApiRouteError({
      error,
      route: "GET /api/notifications",
      fallbackMessage: "Falha ao carregar notificacoes."
    });
  }
}
