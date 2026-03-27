import { NextResponse } from "next/server";

import {
  chatSessionCreateSchema,
  chatSessionsQuerySchema
} from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleChatApiRouteError } from "@/server/services/chat/chat-error-mapper";
import {
  createChatSession,
  listChatSessions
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
    const query = chatSessionsQuerySchema.parse({
      limit: url.searchParams.get("limit") ?? undefined
    });
    const items = await listChatSessions({
      userId: user.id,
      analysisId: id,
      limit: query.limit
    });

    return NextResponse.json({
      items
    });
  } catch (error) {
    return handleChatApiRouteError({
      error,
      route: "GET /api/analyses/[id]/chat/sessions",
      fallbackMessage: "Falha ao carregar sessoes do chat.",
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
    const payload = chatSessionCreateSchema.parse(await request.json().catch(() => ({})));
    const session = await createChatSession({
      userId: user.id,
      analysisId: id,
      title: payload.title
    });

    return NextResponse.json(
      {
        session
      },
      {
        status: 201
      }
    );
  } catch (error) {
    return handleChatApiRouteError({
      error,
      route: "POST /api/analyses/[id]/chat/sessions",
      fallbackMessage: "Falha ao criar sessao de chat.",
      context: {
        analysisId: id
      },
      isAdmin
    });
  }
}
