import { NextResponse } from "next/server";

import {
  chatMessagesQuerySchema,
  chatSendMessageSchema
} from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleChatApiRouteError } from "@/server/services/chat/chat-error-mapper";
import {
  listChatMessages,
  sendChatMessage
} from "@/server/services/chat/chat-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  let isAdmin = false;

  try {
    const user = await requireCurrentUserForApi(request);
    isAdmin = user.role === "ADMIN";
    const url = new URL(request.url);
    const query = chatMessagesQuerySchema.parse({
      sessionId: url.searchParams.get("sessionId") ?? "",
      limit: url.searchParams.get("limit") ?? undefined
    });
    const items = await listChatMessages({
      userId: user.id,
      analysisId: id,
      sessionId: query.sessionId,
      limit: query.limit
    });

    return NextResponse.json({
      items
    });
  } catch (error) {
    return handleChatApiRouteError({
      error,
      route: "GET /api/analyses/[id]/chat/messages",
      fallbackMessage: "Falha ao carregar mensagens do chat.",
      context: {
        analysisId: id
      },
      isAdmin
    });
  }
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  let isAdmin = false;

  try {
    const user = await requireCurrentUserForApi(request);
    isAdmin = user.role === "ADMIN";
    const payload = chatSendMessageSchema.parse(await request.json().catch(() => ({})));
    const result = await sendChatMessage({
      userId: user.id,
      analysisId: id,
      sessionId: payload.sessionId,
      message: payload.message,
      mode: payload.mode
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleChatApiRouteError({
      error,
      route: "POST /api/analyses/[id]/chat/messages",
      fallbackMessage: "Falha ao enviar mensagem para o chat.",
      context: {
        analysisId: id
      },
      isAdmin
    });
  }
}
