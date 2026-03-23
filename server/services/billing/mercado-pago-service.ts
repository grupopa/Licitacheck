import type {
  BillingCheckoutStatus,
  PaymentProvider,
  Plan,
  Prisma
} from "@prisma/client";

import { prisma } from "@/server/db";
import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { changeUserPlan } from "@/server/billing/plan-service";
import { toPrismaJsonValue } from "@/lib/prisma-json";

const billingLogger = logger.child({
  scope: "mercado-pago-billing"
});

const MP_API_BASE_URL = "https://api.mercadopago.com";

type MercadoPagoPreapproval = {
  id: string;
  status: string;
  init_point?: string;
  external_reference?: string;
  reason?: string;
  payer_email?: string;
  auto_recurring?: {
    transaction_amount?: number;
    currency_id?: string;
  };
  date_approved?: string;
};

type CreateCheckoutInput = {
  userId: string;
  payerEmail: string;
  plan: Pick<Plan, "key" | "name" | "priceMonthlyCents">;
};

function getMercadoPagoAccessToken() {
  if (!serverEnv.MP_CHECKOUT_ENABLED) {
    throw new AppError({
      message: "Cobranca online desabilitada no ambiente.",
      code: "PAYMENT_DISABLED",
      statusCode: 503,
      exposeMessage: true
    });
  }

  if (!serverEnv.mpAccessToken) {
    throw new AppError({
      message: "Token do Mercado Pago nao configurado.",
      code: "MP_TOKEN_MISSING",
      statusCode: 500,
      exposeMessage: true
    });
  }

  return serverEnv.mpAccessToken;
}

function mapMercadoPagoStatus(status: string): BillingCheckoutStatus {
  const normalized = status.trim().toLowerCase();

  if (normalized === "authorized") {
    return "APPROVED";
  }

  if (normalized === "cancelled" || normalized === "canceled" || normalized === "paused") {
    return "CANCELED";
  }

  if (normalized === "rejected") {
    return "REJECTED";
  }

  return "PENDING";
}

function buildWebhookNotificationUrl() {
  const url = new URL("/api/billing/mercadopago/webhook", serverEnv.APP_BASE_URL);

  // Keep backward compatibility with shared-token mode when signature secret is not configured.
  if (serverEnv.mpWebhookToken && !serverEnv.mpWebhookSecret) {
    url.searchParams.set("token", serverEnv.mpWebhookToken);
  }

  return url.toString();
}

async function fetchMercadoPagoJson<TResponse>(input: {
  path: string;
  method: "GET" | "POST";
  body?: unknown;
}) {
  const accessToken = getMercadoPagoAccessToken();

  const response = await fetch(`${MP_API_BASE_URL}${input.path}`, {
    method: input.method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: input.body ? JSON.stringify(input.body) : undefined,
    cache: "no-store"
  });

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (!response.ok) {
    const rawMessage =
      (typeof payload.message === "string" ? payload.message : undefined) ??
      (typeof payload.error === "string" ? payload.error : undefined);
    const isClientError = response.status >= 400 && response.status < 500;

    let userMessage = "Falha ao comunicar com gateway de pagamento.";

    if (response.status === 400) {
      userMessage =
        "Requisicao invalida no Mercado Pago. Verifique se a aplicacao esta habilitada para assinatura recorrente.";
    } else if (response.status === 401 || response.status === 403) {
      userMessage =
        "Credenciais de producao do Mercado Pago invalidas ou sem permissao para assinaturas.";
    } else if (rawMessage) {
      userMessage = `Mercado Pago retornou erro: ${rawMessage}.`;
    }

    billingLogger.error("Mercado Pago API request failed.", {
      path: input.path,
      status: response.status,
      rawMessage
    });

    throw new AppError({
      message: userMessage,
      code: "MP_API_ERROR",
      statusCode: isClientError ? 400 : 502,
      exposeMessage: true,
      details: {
        path: input.path,
        status: response.status,
        rawMessage
      }
    });
  }

  return payload as TResponse;
}

export async function createMercadoPagoCheckout(input: CreateCheckoutInput) {
  const amount = Number((input.plan.priceMonthlyCents / 100).toFixed(2));
  const externalReference = `lc_${input.userId}_${input.plan.key}_${Date.now()}`;

  const checkoutSession = await prisma.billingCheckoutSession.create({
    data: {
      userId: input.userId,
      provider: "MERCADO_PAGO",
      planKey: input.plan.key,
      amountCents: input.plan.priceMonthlyCents,
      currency: "BRL",
      externalReference,
      status: "PENDING"
    }
  });

  try {
    const preapproval = await fetchMercadoPagoJson<MercadoPagoPreapproval>({
      path: "/preapproval",
      method: "POST",
      body: {
        reason: `Assinatura ${input.plan.name} - LicitaCheck`,
        external_reference: externalReference,
        payer_email: input.payerEmail,
        back_url: `${serverEnv.APP_BASE_URL}/account`,
        notification_url: buildWebhookNotificationUrl(),
        status: "pending",
        auto_recurring: {
          frequency: 1,
          frequency_type: "months",
          transaction_amount: amount,
          currency_id: "BRL"
        }
      }
    });

    if (!preapproval.id || !preapproval.init_point) {
      throw new AppError({
        message: "Gateway de pagamento nao retornou link de checkout.",
        code: "MP_CHECKOUT_URL_MISSING",
        statusCode: 502
      });
    }

    const updatedSession = await prisma.billingCheckoutSession.update({
      where: {
        id: checkoutSession.id
      },
      data: {
        providerCheckoutId: preapproval.id,
        initPoint: preapproval.init_point,
        metadata: toPrismaJsonValue({
          reason: preapproval.reason,
          payerEmail: preapproval.payer_email
        })
      }
    });

    return {
      checkoutUrl: preapproval.init_point,
      session: updatedSession
    };
  } catch (error) {
    await prisma.billingCheckoutSession.update({
      where: {
        id: checkoutSession.id
      },
      data: {
        status: "REJECTED",
        metadata: toPrismaJsonValue({
          error: error instanceof Error ? error.message : "unknown_error"
        })
      }
    });

    throw error;
  }
}

function extractPreapprovalId(input: { requestUrl: URL; payload: unknown }) {
  if (typeof input.payload === "object" && input.payload !== null) {
    const payloadRecord = input.payload as Record<string, unknown>;
    const data = payloadRecord.data;

    if (typeof data === "object" && data !== null) {
      const dataRecord = data as Record<string, unknown>;
      if (typeof dataRecord.id === "string" && dataRecord.id.length > 0) {
        return dataRecord.id;
      }
    }

    if (typeof payloadRecord.id === "string" && payloadRecord.id.length > 0) {
      return payloadRecord.id;
    }
  }

  const queryId =
    input.requestUrl.searchParams.get("data.id") ??
    input.requestUrl.searchParams.get("id") ??
    undefined;

  if (queryId && queryId.length > 0) {
    return queryId;
  }

  return undefined;
}

function sanitizeWebhookPayload(payload: unknown) {
  if (typeof payload !== "object" || payload === null) {
    return {
      type: "unknown"
    };
  }

  const record = payload as Record<string, unknown>;
  const data =
    typeof record.data === "object" && record.data !== null
      ? (record.data as Record<string, unknown>)
      : null;

  return {
    id: typeof record.id === "string" ? record.id : null,
    type: typeof record.type === "string" ? record.type : null,
    topic: typeof record.topic === "string" ? record.topic : null,
    action: typeof record.action === "string" ? record.action : null,
    dateCreated:
      typeof record.date_created === "string"
        ? record.date_created
        : typeof record.dateCreated === "string"
          ? record.dateCreated
          : null,
    data: data
      ? {
          id: typeof data.id === "string" ? data.id : null
        }
      : null
  };
}

export async function processMercadoPagoWebhook(input: {
  requestUrl: URL;
  payload: unknown;
}) {
  const preapprovalId = extractPreapprovalId(input);
  const sanitizedPayload = sanitizeWebhookPayload(input.payload);
  const eventType =
    typeof input.payload === "object" &&
    input.payload !== null &&
    typeof (input.payload as Record<string, unknown>).type === "string"
      ? ((input.payload as Record<string, unknown>).type as string)
      : "unknown";

  const event = await prisma.billingWebhookEvent.create({
    data: {
      provider: "MERCADO_PAGO",
      eventType,
      externalId: preapprovalId ?? null,
      payload: toPrismaJsonValue(sanitizedPayload)
    }
  });

  if (!preapprovalId) {
    billingLogger.warn("Webhook without preapproval id.", {
      eventId: event.id
    });

    return {
      processed: false,
      reason: "missing_preapproval_id"
    };
  }

  const preapproval = await fetchMercadoPagoJson<MercadoPagoPreapproval>({
    path: `/preapproval/${preapprovalId}`,
    method: "GET"
  });

  const session =
    (preapproval.external_reference
      ? await prisma.billingCheckoutSession.findUnique({
          where: {
            externalReference: preapproval.external_reference
          }
        })
      : null) ??
    (await prisma.billingCheckoutSession.findFirst({
      where: {
        provider: "MERCADO_PAGO",
        providerCheckoutId: preapproval.id
      }
    }));

  if (!session) {
    billingLogger.warn("Webhook preapproval not mapped to checkout session.", {
      preapprovalId,
      externalReference: preapproval.external_reference
    });

    await prisma.billingWebhookEvent.update({
      where: {
        id: event.id
      },
      data: {
        processedAt: new Date()
      }
    });

    return {
      processed: false,
      reason: "session_not_found"
    };
  }

  const mappedStatus = mapMercadoPagoStatus(preapproval.status);
  const updates: Prisma.BillingCheckoutSessionUpdateInput = {
    status: mappedStatus,
    providerCheckoutId: preapproval.id,
    initPoint: preapproval.init_point ?? session.initPoint,
    metadata: toPrismaJsonValue({
      rawStatus: preapproval.status,
      payerEmail: preapproval.payer_email,
      amount: preapproval.auto_recurring?.transaction_amount,
      currency: preapproval.auto_recurring?.currency_id
    })
  };

  if (mappedStatus === "APPROVED" && session.status !== "APPROVED") {
    await changeUserPlan(session.userId, session.planKey);
    updates.paidAt = preapproval.date_approved ? new Date(preapproval.date_approved) : new Date();
  }

  await prisma.billingCheckoutSession.update({
    where: {
      id: session.id
    },
    data: updates
  });

  await prisma.billingWebhookEvent.update({
    where: {
      id: event.id
    },
    data: {
      userId: session.userId,
      processedAt: new Date()
    }
  });

  return {
    processed: true,
    checkoutSessionId: session.id,
    status: mappedStatus as BillingCheckoutStatus,
    provider: "MERCADO_PAGO" as PaymentProvider
  };
}
