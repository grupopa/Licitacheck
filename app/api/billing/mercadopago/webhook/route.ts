import { NextResponse } from "next/server";

import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { processMercadoPagoWebhook } from "@/server/services/billing/mercado-pago-service";

function isWebhookTokenValid(requestUrl: URL) {
  if (!serverEnv.mpWebhookToken) {
    return true;
  }

  const providedToken = requestUrl.searchParams.get("token");
  return providedToken === serverEnv.mpWebhookToken;
}

async function readRequestPayload(request: Request) {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

  if (contentType.includes("application/json")) {
    return request.json().catch(() => ({}));
  }

  if (contentType.includes("application/x-www-form-urlencoded")) {
    const formData = await request.formData();
    return Object.fromEntries(formData.entries());
  }

  return {};
}

export async function POST(request: Request) {
  const requestUrl = new URL(request.url);

  if (!isWebhookTokenValid(requestUrl)) {
    return NextResponse.json(
      {
        error: "Webhook token invalido."
      },
      {
        status: 401
      }
    );
  }

  try {
    const payload = await readRequestPayload(request);
    const result = await processMercadoPagoWebhook({
      requestUrl,
      payload
    });

    return NextResponse.json(
      {
        ok: true,
        processed: result.processed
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
      route: "POST /api/billing/mercadopago/webhook",
      fallbackMessage: "Falha ao processar webhook de pagamento."
    });
  }
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);

  if (!isWebhookTokenValid(requestUrl)) {
    return NextResponse.json(
      {
        error: "Webhook token invalido."
      },
      {
        status: 401
      }
    );
  }

  return NextResponse.json({
    ok: true
  });
}
