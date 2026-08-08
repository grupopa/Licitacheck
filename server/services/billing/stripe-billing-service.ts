import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  BillingCheckoutSession,
  BillingCheckoutStatus,
  PaymentProvider,
  Plan,
  Prisma
} from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import {
  getPlanPriceCents,
  type BillingCycle
} from "@/server/billing/plan-catalog";
import { changeUserPlan } from "@/server/billing/plan-service";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

const billingLogger = logger.child({
  scope: "stripe-billing"
});

const STRIPE_API_BASE_URL = "https://api.stripe.com/v1";
const STRIPE_WEBHOOK_TOLERANCE_SECONDS = 300;

type CreateCheckoutInput = {
  userId: string;
  payerEmail: string;
  plan: Pick<Plan, "key" | "name" | "priceMonthlyCents">;
  uiMode?: "redirect" | "embedded";
  billingCycle?: BillingCycle;
};

type StripeCheckoutSessionResponse = {
  id?: string;
  url?: string;
  client_secret?: string | null;
  mode?: string;
  status?: string;
  payment_status?: string;
  subscription?: string | null;
  metadata?: Record<string, string>;
};

type StripeSubscriptionResponse = {
  id?: string;
  status?: string;
  current_period_start?: number;
  current_period_end?: number;
};

type StripeWebhookResult = {
  processed: boolean;
  reason?: string;
  checkoutSessionId?: string;
  status?: BillingCheckoutStatus;
  provider: PaymentProvider;
};

type InternalWebhookResult = {
  processed: boolean;
  reason?: string;
  checkoutSessionId?: string;
  status?: BillingCheckoutStatus;
  userId?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asUnixTimestampDate(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return new Date(value * 1000);
}

function getStripeSecretKey() {
  if (!serverEnv.STRIPE_CHECKOUT_ENABLED) {
    throw new AppError({
      message: "Cobranca online desabilitada no ambiente.",
      code: "PAYMENT_DISABLED",
      statusCode: 503,
      exposeMessage: true
    });
  }

  if (!serverEnv.stripeSecretKey) {
    throw new AppError({
      message: "Token da Stripe não configurado.",
      code: "STRIPE_SECRET_KEY_MISSING",
      statusCode: 500,
      exposeMessage: true
    });
  }

  return serverEnv.stripeSecretKey;
}

async function fetchStripeApiJson<TResponse>(input: {
  path: string;
  method: "GET" | "POST";
  formBody?: URLSearchParams;
}) {
  const secretKey = getStripeSecretKey();
  const response = await fetch(`${STRIPE_API_BASE_URL}${input.path}`, {
    method: input.method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      ...(input.formBody
        ? {
            "Content-Type": "application/x-www-form-urlencoded"
          }
        : {})
    },
    body: input.formBody ? input.formBody.toString() : undefined,
    cache: "no-store"
  });

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (!response.ok) {
    const errorNode = isRecord(payload.error) ? payload.error : null;
    const rawMessage =
      asTrimmedString(errorNode?.message) ??
      asTrimmedString(payload.message) ??
      asTrimmedString(payload.error);
    const isClientError = response.status >= 400 && response.status < 500;

    const userMessage = "Falha ao iniciar pagamento online. Tente novamente em instantes.";

    billingLogger.error("Stripe API request failed.", {
      path: input.path,
      status: response.status,
      rawMessage
    });

    throw new AppError({
      message: userMessage,
      code: "STRIPE_API_ERROR",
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

function mergeSessionMetadata(
  existingMetadata: Prisma.JsonValue | null,
  patch: Record<string, unknown>
) {
  const current = isRecord(existingMetadata) ? existingMetadata : {};

  return toPrismaJsonValue({
    ...current,
    ...patch
  });
}

async function fetchStripeSubscriptionWindow(subscriptionId: string) {
  const payload = await fetchStripeApiJson<StripeSubscriptionResponse>({
    path: `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    method: "GET"
  });

  const periodStart = asUnixTimestampDate(payload.current_period_start);
  const periodEnd = asUnixTimestampDate(payload.current_period_end);
  const status = asTrimmedString(payload.status);

  return {
    periodStart,
    periodEnd,
    status
  };
}

async function findCheckoutSessionByStripeSubscriptionId(stripeSubscriptionId: string) {
  const sessions = await prisma.billingCheckoutSession.findMany({
    where: {
      provider: "STRIPE"
    },
    orderBy: {
      createdAt: "desc"
    },
    take: 400
  });

  for (const session of sessions) {
    const metadata = isRecord(session.metadata) ? session.metadata : null;
    const metadataSubscriptionId = asTrimmedString(metadata?.stripeSubscriptionId);

    if (metadataSubscriptionId === stripeSubscriptionId) {
      return session;
    }
  }

  return null;
}

async function resolveCheckoutSessionFromStripeObject(objectRecord: Record<string, unknown>) {
  const clientReferenceId = asTrimmedString(objectRecord.client_reference_id);
  const providerCheckoutId = asTrimmedString(objectRecord.id);
  const metadata = isRecord(objectRecord.metadata) ? objectRecord.metadata : null;
  const metadataExternalReference =
    asTrimmedString(metadata?.externalReference) ?? asTrimmedString(metadata?.external_reference);
  const stripeSubscriptionId = asTrimmedString(objectRecord.subscription);

  const externalReference = metadataExternalReference ?? clientReferenceId;

  if (externalReference) {
    const byReference = await prisma.billingCheckoutSession.findUnique({
      where: {
        externalReference
      }
    });

    if (byReference) {
      return byReference;
    }
  }

  if (providerCheckoutId) {
    const byProviderCheckoutId = await prisma.billingCheckoutSession.findFirst({
      where: {
        provider: "STRIPE",
        providerCheckoutId
      }
    });

    if (byProviderCheckoutId) {
      return byProviderCheckoutId;
    }
  }

  if (stripeSubscriptionId) {
    return findCheckoutSessionByStripeSubscriptionId(stripeSubscriptionId);
  }

  return null;
}

async function markCheckoutSessionStatus(input: {
  session: BillingCheckoutSession;
  status: BillingCheckoutStatus;
  stripeCheckoutId?: string | null;
  stripeSubscriptionId?: string | null;
  stripeCustomerId?: string | null;
  paidAt?: Date | null;
  stripeRawStatus?: string | null;
}) {
  const metadataPatch: Record<string, unknown> = {
    stripeRawStatus: input.stripeRawStatus ?? null
  };

  if (input.stripeSubscriptionId) {
    metadataPatch.stripeSubscriptionId = input.stripeSubscriptionId;
  }

  if (input.stripeCustomerId) {
    metadataPatch.stripeCustomerId = input.stripeCustomerId;
  }

  await prisma.billingCheckoutSession.update({
    where: {
      id: input.session.id
    },
    data: {
      status: input.status,
      providerCheckoutId: input.stripeCheckoutId ?? input.session.providerCheckoutId,
      paidAt: input.paidAt ?? (input.status === "APPROVED" ? new Date() : input.session.paidAt),
      metadata: mergeSessionMetadata(input.session.metadata, metadataPatch)
    }
  });
}

async function syncUserPlanWithStripeSession(input: {
  session: BillingCheckoutSession;
  stripeSubscriptionId: string | null;
}) {
  if (!input.stripeSubscriptionId) {
    await changeUserPlan(input.session.userId, input.session.planKey);
    return;
  }

  const stripeWindow = await fetchStripeSubscriptionWindow(input.stripeSubscriptionId).catch(
    () => null
  );

  const stripeStatus = stripeWindow?.status?.toLowerCase() ?? "active";
  const subscriptionStatus = stripeStatus === "trialing" ? "TRIALING" : "ACTIVE";

  await changeUserPlan(input.session.userId, input.session.planKey, {
    periodStart: stripeWindow?.periodStart ?? new Date(),
    periodEnd: stripeWindow?.periodEnd ?? undefined,
    status: subscriptionStatus
  });
}

function parseStripeEventPayload(payloadText: string) {
  const payload = JSON.parse(payloadText) as Record<string, unknown>;
  const eventId = asTrimmedString(payload.id);
  const eventType = asTrimmedString(payload.type) ?? "unknown";
  const data = isRecord(payload.data) ? payload.data : null;
  const eventObject = isRecord(data?.object) ? data.object : null;

  return {
    payload,
    eventId,
    eventType,
    eventObject
  };
}

function sanitizeStripeEventPayload(payload: Record<string, unknown>) {
  const data = isRecord(payload.data) ? payload.data : null;
  const dataObject = isRecord(data?.object) ? data.object : null;

  return {
    id: asTrimmedString(payload.id),
    type: asTrimmedString(payload.type),
    created: typeof payload.created === "number" ? payload.created : null,
    livemode: Boolean(payload.livemode),
    data: dataObject
      ? {
          objectId: asTrimmedString(dataObject.id),
          objectType: asTrimmedString(dataObject.object),
          subscription: asTrimmedString(dataObject.subscription),
          clientReferenceId: asTrimmedString(dataObject.client_reference_id)
        }
      : null
  };
}

async function handleCheckoutCompleted(eventObject: Record<string, unknown>): Promise<InternalWebhookResult> {
  const session = await resolveCheckoutSessionFromStripeObject(eventObject);

  if (!session) {
    return {
      processed: false,
      reason: "session_not_found"
    };
  }

  const stripeSubscriptionId = asTrimmedString(eventObject.subscription);
  const stripeCheckoutId = asTrimmedString(eventObject.id);
  const stripeCustomerId = asTrimmedString(eventObject.customer);
  const paymentStatus = asTrimmedString(eventObject.payment_status);

  await syncUserPlanWithStripeSession({
    session,
    stripeSubscriptionId
  });

  await markCheckoutSessionStatus({
    session,
    status: "APPROVED",
    stripeCheckoutId,
    stripeSubscriptionId,
    stripeCustomerId,
    paidAt: new Date(),
    stripeRawStatus: paymentStatus
  });

  return {
    processed: true,
    checkoutSessionId: session.id,
    status: "APPROVED",
    userId: session.userId
  };
}

async function handleCheckoutExpired(eventObject: Record<string, unknown>): Promise<InternalWebhookResult> {
  const session = await resolveCheckoutSessionFromStripeObject(eventObject);

  if (!session) {
    return {
      processed: false,
      reason: "session_not_found"
    };
  }

  await markCheckoutSessionStatus({
    session,
    status: "CANCELED",
    stripeCheckoutId: asTrimmedString(eventObject.id),
    stripeSubscriptionId: asTrimmedString(eventObject.subscription),
    stripeCustomerId: asTrimmedString(eventObject.customer),
    stripeRawStatus: asTrimmedString(eventObject.status)
  });

  return {
    processed: true,
    checkoutSessionId: session.id,
    status: "CANCELED",
    userId: session.userId
  };
}

async function handleInvoicePaid(eventObject: Record<string, unknown>): Promise<InternalWebhookResult> {
  const stripeSubscriptionId = asTrimmedString(eventObject.subscription);

  if (!stripeSubscriptionId) {
    return {
      processed: false,
      reason: "invoice_without_subscription"
    };
  }

  const session = await findCheckoutSessionByStripeSubscriptionId(stripeSubscriptionId);

  if (!session) {
    return {
      processed: false,
      reason: "session_not_found"
    };
  }

  if (session.status === "CANCELED") {
    return {
      processed: false,
      reason: "session_canceled"
    };
  }

  await syncUserPlanWithStripeSession({
    session,
    stripeSubscriptionId
  });

  await markCheckoutSessionStatus({
    session,
    status: "APPROVED",
    stripeSubscriptionId,
    stripeRawStatus: asTrimmedString(eventObject.status),
    paidAt: new Date()
  });

  return {
    processed: true,
    checkoutSessionId: session.id,
    status: "APPROVED",
    userId: session.userId
  };
}

async function handleInvoicePaymentFailed(eventObject: Record<string, unknown>): Promise<InternalWebhookResult> {
  const stripeSubscriptionId = asTrimmedString(eventObject.subscription);

  if (!stripeSubscriptionId) {
    return {
      processed: false,
      reason: "invoice_without_subscription"
    };
  }

  const session = await findCheckoutSessionByStripeSubscriptionId(stripeSubscriptionId);

  if (!session) {
    return {
      processed: false,
      reason: "session_not_found"
    };
  }

  await markCheckoutSessionStatus({
    session,
    status: "REJECTED",
    stripeSubscriptionId,
    stripeRawStatus: asTrimmedString(eventObject.status)
  });

  return {
    processed: true,
    checkoutSessionId: session.id,
    status: "REJECTED",
    userId: session.userId
  };
}

async function handleSubscriptionDeleted(eventObject: Record<string, unknown>): Promise<InternalWebhookResult> {
  const stripeSubscriptionId = asTrimmedString(eventObject.id);

  if (!stripeSubscriptionId) {
    return {
      processed: false,
      reason: "subscription_without_id"
    };
  }

  const session = await findCheckoutSessionByStripeSubscriptionId(stripeSubscriptionId);

  if (!session) {
    return {
      processed: false,
      reason: "session_not_found"
    };
  }

  await markCheckoutSessionStatus({
    session,
    status: "CANCELED",
    stripeSubscriptionId,
    stripeRawStatus: asTrimmedString(eventObject.status)
  });

  return {
    processed: true,
    checkoutSessionId: session.id,
    status: "CANCELED",
    userId: session.userId
  };
}

function parseStripeSignatureHeader(rawHeader: string | null) {
  const value = rawHeader?.trim();

  if (!value) {
    return null;
  }

  const signatures: string[] = [];
  let timestamp: string | null = null;

  for (const token of value.split(",")) {
    const [key, ...rest] = token.trim().split("=");
    const normalizedKey = key?.trim().toLowerCase();
    const normalizedValue = rest.join("=").trim();

    if (!normalizedKey || !normalizedValue) {
      continue;
    }

    if (normalizedKey === "t") {
      timestamp = normalizedValue;
      continue;
    }

    if (normalizedKey === "v1") {
      signatures.push(normalizedValue.toLowerCase());
    }
  }

  if (!timestamp || signatures.length === 0) {
    return null;
  }

  return {
    timestamp,
    signatures
  };
}

function timingSafeStringCompare(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

export function verifyStripeWebhookSignature(input: {
  payloadText: string;
  signatureHeader: string | null;
}) {
  const webhookSecret = serverEnv.stripeWebhookSecret?.trim();

  if (!webhookSecret) {
    return false;
  }

  const parsed = parseStripeSignatureHeader(input.signatureHeader);

  if (!parsed) {
    return false;
  }

  const issuedAtSeconds = Number(parsed.timestamp);
  if (!Number.isFinite(issuedAtSeconds)) {
    return false;
  }

  const nowSeconds = Date.now() / 1000;
  if (Math.abs(nowSeconds - issuedAtSeconds) > STRIPE_WEBHOOK_TOLERANCE_SECONDS) {
    return false;
  }

  const signedPayload = `${parsed.timestamp}.${input.payloadText}`;
  const expectedSignature = createHmac("sha256", webhookSecret)
    .update(signedPayload)
    .digest("hex")
    .toLowerCase();

  return parsed.signatures.some((signature) => timingSafeStringCompare(signature, expectedSignature));
}

export async function createStripeCheckout(input: CreateCheckoutInput) {
  const useEmbeddedCheckout = input.uiMode === "embedded";
  const uiMode = useEmbeddedCheckout ? "embedded_page" : "redirect";
  const billingCycle = input.billingCycle === "annual" ? "annual" : "monthly";
  const amountCents = getPlanPriceCents({
    planKey: input.plan.key,
    priceMonthlyCents: input.plan.priceMonthlyCents,
    billingCycle
  });
  const recurringInterval = billingCycle === "annual" ? "year" : "month";
  const externalReference = `lc_${input.userId}_${input.plan.key}_${Date.now()}`;
  const checkoutSession = await prisma.billingCheckoutSession.create({
    data: {
      userId: input.userId,
      provider: "STRIPE",
      planKey: input.plan.key,
      amountCents,
      currency: "BRL",
      externalReference,
      status: "PENDING"
    }
  });

  try {
    const body = new URLSearchParams();
    body.set("mode", "subscription");
    if (useEmbeddedCheckout) {
      body.set("ui_mode", "embedded_page");
      body.set(
        "return_url",
        `${serverEnv.APP_BASE_URL}/account?billing=success&session_id={CHECKOUT_SESSION_ID}`
      );
    } else {
      body.set("success_url", `${serverEnv.APP_BASE_URL}/account?billing=success`);
      body.set("cancel_url", `${serverEnv.APP_BASE_URL}/pricing?billing=cancelled`);
    }
    body.set("customer_email", input.payerEmail);
    body.set("client_reference_id", externalReference);

    body.set("line_items[0][quantity]", "1");
    body.set("line_items[0][price_data][currency]", "brl");
    body.set("line_items[0][price_data][unit_amount]", String(amountCents));
    body.set("line_items[0][price_data][recurring][interval]", recurringInterval);
    body.set(
      "line_items[0][price_data][product_data][name]",
      `Assinatura ${input.plan.name} ${billingCycle === "annual" ? "Anual" : "Mensal"} - LicitaCheck`
    );

    body.set("metadata[externalReference]", externalReference);
    body.set("metadata[userId]", input.userId);
    body.set("metadata[planKey]", input.plan.key);
    body.set("metadata[billingCycle]", billingCycle);
    body.set("subscription_data[metadata][externalReference]", externalReference);
    body.set("subscription_data[metadata][userId]", input.userId);
    body.set("subscription_data[metadata][planKey]", input.plan.key);
    body.set("subscription_data[metadata][billingCycle]", billingCycle);
    body.set("subscription_data[metadata][checkoutSessionId]", checkoutSession.id);
    body.set(
      "subscription_data[description]",
      `Plano ${input.plan.name} ${billingCycle === "annual" ? "Anual" : "Mensal"} - LicitaCheck`
    );

    body.set("allow_promotion_codes", "true");
    body.set("billing_address_collection", "auto");
    body.set("subscription_data[metadata][provider]", "stripe");
    body.set("payment_method_types[0]", "card");

    const stripeCheckout = await fetchStripeApiJson<StripeCheckoutSessionResponse>({
      path: "/checkout/sessions",
      method: "POST",
      formBody: body
    });

    const stripeCheckoutId = asTrimmedString(stripeCheckout.id);
    const checkoutUrl = asTrimmedString(stripeCheckout.url);
    const clientSecret = asTrimmedString(stripeCheckout.client_secret);

    if (!stripeCheckoutId || (useEmbeddedCheckout ? !clientSecret : !checkoutUrl)) {
      throw new AppError({
        message:
          useEmbeddedCheckout
            ? "Gateway de pagamento nao retornou credencial do checkout embutido."
            : "Gateway de pagamento nao retornou link de checkout.",
        code: "STRIPE_CHECKOUT_URL_MISSING",
        statusCode: 502
      });
    }

    const updatedSession = await prisma.billingCheckoutSession.update({
      where: {
        id: checkoutSession.id
      },
      data: {
        providerCheckoutId: stripeCheckoutId,
        initPoint: checkoutUrl ?? null,
        metadata: mergeSessionMetadata(checkoutSession.metadata, {
          stripeCheckoutId,
          uiMode,
          stripeMode: stripeCheckout.mode ?? null,
          stripeStatus: stripeCheckout.status ?? null,
          stripePaymentStatus: stripeCheckout.payment_status ?? null,
          billingCycle,
          amountCents
        })
      }
    });

    return {
      checkoutUrl,
      clientSecret,
      session: updatedSession
    };
  } catch (error) {
    await prisma.billingCheckoutSession.update({
      where: {
        id: checkoutSession.id
      },
      data: {
        status: "REJECTED",
        metadata: mergeSessionMetadata(checkoutSession.metadata, {
          error: error instanceof Error ? error.message : "unknown_error"
        })
      }
    });

    throw error;
  }
}

export async function processStripeWebhook(input: {
  payloadText: string;
}) {
  if (!serverEnv.STRIPE_CHECKOUT_ENABLED) {
    return {
      processed: false,
      reason: "stripe_checkout_disabled",
      provider: "STRIPE" as PaymentProvider
    } satisfies StripeWebhookResult;
  }

  const { payload, eventId, eventType, eventObject } = parseStripeEventPayload(input.payloadText);
  const event = await prisma.billingWebhookEvent.create({
    data: {
      provider: "STRIPE",
      eventType,
      externalId: eventId,
      payload: toPrismaJsonValue(sanitizeStripeEventPayload(payload))
    }
  });

  let result: InternalWebhookResult = {
    processed: false,
    reason: eventObject ? "ignored_event_type" : "invalid_event_payload"
  };

  if (eventObject) {
    if (eventType === "checkout.session.completed") {
      result = await handleCheckoutCompleted(eventObject);
    } else if (eventType === "checkout.session.expired") {
      result = await handleCheckoutExpired(eventObject);
    } else if (eventType === "invoice.paid") {
      result = await handleInvoicePaid(eventObject);
    } else if (eventType === "invoice.payment_failed") {
      result = await handleInvoicePaymentFailed(eventObject);
    } else if (eventType === "customer.subscription.deleted") {
      result = await handleSubscriptionDeleted(eventObject);
    }
  }

  await prisma.billingWebhookEvent.update({
    where: {
      id: event.id
    },
    data: {
      userId: result.userId ?? null,
      processedAt: new Date()
    }
  });

  if (!result.processed) {
    billingLogger.warn("Stripe webhook processed without billing state change.", {
      eventId: event.id,
      eventType,
      reason: result.reason
    });
  }

  return {
    processed: result.processed,
    reason: result.reason,
    checkoutSessionId: result.checkoutSessionId,
    status: result.status,
    provider: "STRIPE" as PaymentProvider
  } satisfies StripeWebhookResult;
}
