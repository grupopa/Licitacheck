import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { markUserNotificationAsRead } from "@/server/services/notifications/user-notification-service";

const markReadSchema = z.object({
  read: z.literal(true).optional().default(true)
});

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    markReadSchema.parse(await request.json().catch(() => ({})));
    const result = await markUserNotificationAsRead({
      userId: user.id,
      notificationId: id
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/notifications/[id]",
      fallbackMessage: "Falha ao atualizar notificacao.",
      context: {
        notificationId: id
      }
    });
  }
}
