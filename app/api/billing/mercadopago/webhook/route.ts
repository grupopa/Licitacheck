import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { processMercadoPagoWebhook } from "@/server/services/billing/mercado-pago-service";

function timingSafeTokenMatch(provided: string, expected: string) {
  const providedBuffer = Buffer.from(provided.trim());
  const expectedBuffer = Buffer.from(expected.trim());

  if (providedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(providedBuffer, expectedBuffer);
}

function resolveProvidedWebhookToken(request: Request, requestUrl: URL) {
  return (
    request.headers.get("x-webhook-token")?.trim() ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ||
    requestUrl.searchParams.get("token")?.trim() ||
    null
  );
}

function isWebhookTokenValid(request: Request, requestUrl: URL) {
  const expectedToken = serverEnv.mpWebhookToken?.trim();

  if (!expectedToken) {
    return true;
  }

  const providedToken = resolveProvidedWebhookToken(request, requestUrl);

  if (!providedToken) {
    return false;
  }

  return timingSafeTokenMatch(providedToken, expectedToken);
}

function parseSignatureHeader(rawHeader: string | null) {
  if (!rawHeader) {
    return null;
  }

  const values = new Map<string, string>();

  for (const token of rawHeader.split(",")) {
    const [key, ...rawValue] = token.split("=");
    const normalizedKey = key?.trim().toLowerCase();
    const normalizedValue = rawValue.join("=").trim();

    if (!normalizedKey || !normalizedValue) {
      continue;
    }

    values.set(normalizedKey, normalizedValue);
  }

  const ts = values.get("ts");
  const v1 = values.get("v1");

  if (!ts || !v1) {
    return null;
  }

  return {
    ts,
    v1: v1.toLowerCase()
  };
}

function extractWebhookResourceId(payload: unknown, requestUrl: URL) {
  if (typeof payload === "object" && payload !== null) {
    const payloadRecord = payload as Record<string, unknown>;
    const data = payloadRecord.data;

    if (typeof data === "object" && data !== null) {
      const dataRecord = data as Record<string, unknown>;

      if (typeof dataRecord.id === "string" && dataRecord.id.trim()) {
        return dataRecord.id.trim();
      }
    }

    if (typeof payloadRecord.id === "string" && payloadRecord.id.trim()) {
      return payloadRecord.id.trim();
    }
  }

  return (
    requestUrl.searchParams.get("data.id")?.trim() ||
    requestUrl.searchParams.get("id")?.trim() ||
    null
  );
}

function isWebhookSignatureValid(input: {
  request: Request;
  requestUrl: URL;
  payload: unknown;
}) {
  const webhookSecret = serverEnv.mpWebhookSecret?.trim();

  if (!webhookSecret) {
    return true;
  }

  const parsedSignature = parseSignatureHeader(input.request.headers.get("x-signature"));

  if (!parsedSignature) {
    return false;
  }

  const requestId = input.request.headers.get("x-request-id")?.trim();
  const resourceId = extractWebhookResourceId(input.payload, input.requestUrl);

  if (!requestId || !resourceId) {
    return false;
  }

  const manifest = `id:${resourceId};request-id:${requestId};ts:${parsedSignature.ts};`;
  const expectedSignature = createHmac("sha256", webhookSecret)
    .update(manifest)
    .digest("hex")
    .toLowerCase();

  return timingSafeTokenMatch(parsedSignature.v1, expectedSignature);
}

function isWebhookRequestAuthorized(input: {
  request: Request;
  requestUrl: URL;
  payload: unknown;
}) {
  if (!serverEnv.MP_CHECKOUT_ENABLED) {
    return true;
  }

  const hasTokenConfigured = Boolean(serverEnv.mpWebhookToken?.trim());
  const hasSignatureConfigured = Boolean(serverEnv.mpWebhookSecret?.trim());

  if (!hasTokenConfigured && !hasSignatureConfigured) {
    return false;
  }

  if (hasSignatureConfigured) {
    return isWebhookSignatureValid(input);
  }

  return isWebhookTokenValid(input.request, input.requestUrl);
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

  try {
    const payload = await readRequestPayload(request);

    if (
      !isWebhookRequestAuthorized({
        request,
        requestUrl,
        payload
      })
    ) {
      return NextResponse.json(
        {
          error: "Nao autorizado."
        },
        {
          status: 401
        }
      );
    }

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
