import { NextResponse } from "next/server";

import { dataSubjectRequestCreateSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createDataSubjectRequest,
  getUserPrivacyOverview
} from "@/server/services/privacy/privacy-service";

export async function GET(request: Request) {
  try {
    const currentUser = await requireCurrentUserForApi(request);
    const overview = await getUserPrivacyOverview(currentUser.id);

    return NextResponse.json(
      {
        ok: true,
        requests: overview.requests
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
      route: "GET /api/account/privacy/requests",
      fallbackMessage: "Falha ao consultar solicitacoes LGPD."
    });
  }
}

export async function POST(request: Request) {
  try {
    const currentUser = await requireCurrentUserForApi(request);
    const payload = dataSubjectRequestCreateSchema.parse(await request.json());

    const created = await createDataSubjectRequest({
      userId: currentUser.id,
      subjectEmail: currentUser.email,
      type: payload.type,
      requestText: payload.requestText,
      metadata: {
        source: "account-privacy-center"
      }
    });

    return NextResponse.json(
      {
        ok: true,
        request: created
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
      route: "POST /api/account/privacy/requests",
      fallbackMessage: "Falha ao abrir solicitacao LGPD."
    });
  }
}
