import { NextResponse } from "next/server";

import { notificationsQuerySchema } from "@/lib/validators";
import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createRouteTimer, logSlowApiRoute } from "@/server/http/timing";
import { logger } from "@/server/infra/logging/logger";
import { listUserNotifications } from "@/server/services/notifications/user-notification-service";

const notificationRouteLogger = logger.child({
  route: "GET /api/notifications"
});

export async function GET(request: Request) {
  const timer = createRouteTimer();
  try {
    const user = await requireFastCurrentUserForApi(request);
    timer.mark("auth");

    const url = new URL(request.url);
    const parsed = notificationsQuerySchema.parse({
      page: url.searchParams.get("page") ?? "1",
      pageSize: url.searchParams.get("pageSize") ?? "20"
    });
    timer.mark("parse");

    const result = await listUserNotifications({
      userId: user.id,
      page: parsed.page,
      pageSize: parsed.pageSize
    });
    timer.mark("query");

    const response = NextResponse.json(result, {
      headers: {
        "Cache-Control": "private, max-age=20, stale-while-revalidate=10"
      }
    });
    timer.mark("response");

    const timing = timer.snapshot();
    notificationRouteLogger.info("Notification list timing.", {
      page: parsed.page,
      pageSize: parsed.pageSize,
      totalMs: timing.totalMs,
      steps: timing.steps
    });
    logSlowApiRoute("GET /api/notifications", timer.startedAt, {
      page: parsed.page,
      pageSize: parsed.pageSize,
      ...timing
    });

    return response;
  } catch (error) {
    timer.mark("response");
    const timing = timer.snapshot();
    notificationRouteLogger.warn("Notification list failed.", {
      totalMs: timing.totalMs,
      steps: timing.steps
    });
    logSlowApiRoute("GET /api/notifications", timer.startedAt, { failed: true, ...timing });
    return handleApiRouteError({
      error,
      route: "GET /api/notifications",
      fallbackMessage: "Falha ao carregar notificacoes."
    });
  }
}
