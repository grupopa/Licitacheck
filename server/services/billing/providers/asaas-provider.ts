import { randomUUID, timingSafeEqual } from "node:crypto";
import type {
  BillingCheckoutSession,
  BillingCheckoutStatus,
  PlanKey,
  Prisma,
  SubscriptionStatus
} from "@prisma/client";

import { toPrismaJsonValue } from "@/lib/prisma-json";
import {
  addBillingPeriod,
  getAnnualInstallmentLimit,
  getPlanPriceCents,
  type BillingCycle,
  type PaymentMethod
} from "@/server/billing/plan-catalog";
import { changeUserPlan } from "@/server/billing/plan-service";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import type {
  BillingProvider,
  CreateCheckoutInput,
  WebhookResult
} from "@/server/services/billing/providers/types";

const asaasLogger = logger.child({
  scope: "asaas-billing"
});

type AsaasCheckoutResponse = {
  id?: string;
  url?: string;
  checkoutUrl?: string;
  link?: string;
  invoiceUrl?: string;
  bankSlipUrl?: string;
  pixQrCode?: string;
  pixCopyPaste?: string;
  encodedImage?: string;
  payload?: string;
  payment?: string;
  subscription?: string;
};

type AsaasCustomerResponse = {
  id?: string;
};

type AsaasRequestContext = {
  provider: "asaas";
  asaasEnv: "sandbox" | "production";
  endpoint: string;
  planKey?: PlanKey;
  billingCycle?: BillingCycle;
  paymentMethod?: PaymentMethod;
  amountCents?: number;
  installments?: number | null;
  hasCustomerId?: boolean;
  hasCustomerData?: boolean;
  customerHasName?: boolean;
  customerHasEmail?: boolean;
  customerHasCpfCnpj?: boolean;
  customerHasPhone?: boolean;
};

type AsaasWebhookPayload = {
  event?: string;
  payment?: Record<string, unknown>;
  checkout?: Record<string, unknown>;
  subscription?: Record<string, unknown>;
  id?: string;
};

const PAID_EVENTS = new Set([
  "PAYMENT_RECEIVED",
  "PAYMENT_CONFIRMED",
  "RECEIVED",
  "CONFIRMED"
]);
const OVERDUE_EVENTS = new Set(["PAYMENT_OVERDUE", "OVERDUE"]);
const CANCELED_EVENTS = new Set([
  "PAYMENT_DELETED",
  "PAYMENT_CANCELLED",
  "PAYMENT_CANCELED",
  "PAYMENT_REFUNDED",
  "PAYMENT_CHARGEBACK_REQUESTED",
  "PAYMENT_CHARGEBACK_DISPUTE",
  "PAYMENT_AWAITING_CHARGEBACK_REVERSAL",
  "CANCELLED",
  "CANCELED",
  "REFUNDED",
  "CHARGEBACK"
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown) {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function digitsOnly(value: string | undefined) {
  const digits = value?.replace(/\D/g, "") ?? "";
  return digits.length > 0 ? digits : undefined;
}

function normalizeAsaasPhone(value: string | undefined) {
  const digits = digitsOnly(value);
  if (!digits) {
    return undefined;
  }

  const withoutCountryCode =
    digits.startsWith("55") && (digits.length === 12 || digits.length === 13)
      ? digits.slice(2)
      : digits;

  return withoutCountryCode.length === 10 || withoutCountryCode.length === 11
    ? withoutCountryCode
    : undefined;
}

function centsToDecimal(cents: number) {
  return Number((cents / 100).toFixed(2));
}

function formatAsaasDate(date: Date) {
  return date.toISOString().slice(0, 10);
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

function requireAsaasApiKey() {
  if (!serverEnv.asaasApiKey) {
    throw new AppError({
      message: "Asaas não configurado para checkout.",
      code: "ASAAS_API_KEY_MISSING",
      statusCode: 503,
      exposeMessage: true
    });
  }

  return serverEnv.asaasApiKey;
}

function readAsaasError(payload: Record<string, unknown>) {
  const firstError = Array.isArray(payload.errors) && isRecord(payload.errors[0])
    ? payload.errors[0]
    : null;

  return {
    errorCode:
      asTrimmedString(firstError?.code) ??
      asTrimmedString(payload.code) ??
      asTrimmedString(payload.error),
    errorMessage:
      asTrimmedString(firstError?.description) ??
      asTrimmedString(payload.message) ??
      asTrimmedString(payload.error_description)
  };
}

function isAsaasInvalidPhoneError(error: unknown) {
  if (!(error instanceof AppError) || error.code !== "ASAAS_API_ERROR" || !isRecord(error.details)) {
    return false;
  }

  const errorCode = asTrimmedString(error.details.errorCode)?.toLowerCase();
  const rawMessage = asTrimmedString(error.details.rawMessage)?.toLowerCase() ?? "";

  return (
    errorCode === "invalid_phone" ||
    errorCode === "invalid_mobilephone" ||
    rawMessage.includes("telefone informado") ||
    rawMessage.includes("celular informado")
  );
}

async function fetchAsaasJson<TResponse>(input: {
  path: string;
  method: "GET" | "POST" | "PUT";
  body?: Record<string, unknown>;
  context?: Partial<AsaasRequestContext>;
}) {
  const endpoint = `${serverEnv.asaasBaseUrl}${input.path}`;
  const logContext = {
    provider: "asaas" as const,
    asaasEnv: serverEnv.ASAAS_ENV,
    endpoint: input.path,
    ...input.context
  };

  asaasLogger.info("Asaas API request started.", logContext);

  const response = await fetch(`${serverEnv.asaasBaseUrl}${input.path}`, {
    method: input.method,
    headers: {
      "Content-Type": "application/json",
      access_token: requireAsaasApiKey()
    },
    body: input.body ? JSON.stringify(input.body) : undefined,
    cache: "no-store"
  });

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const { errorCode, errorMessage } = readAsaasError(payload);

  if (!response.ok) {
    asaasLogger.error("Asaas API request failed.", {
      ...logContext,
      status: response.status,
      errorCode,
      errorMessage
    });

    throw new AppError({
      message:
        response.status >= 400 && response.status < 500
          ? "Não foi possível abrir o checkout do Asaas com os dados atuais. Revise seus dados de cobrança e tente novamente."
          : "Falha temporária ao iniciar pagamento no Asaas. Tente novamente em instantes.",
      code: "ASAAS_API_ERROR",
      statusCode: response.status >= 400 && response.status < 500 ? 400 : 502,
      exposeMessage: true,
      details: {
        path: input.path,
        endpoint,
        status: response.status,
        errorCode,
        rawMessage: errorMessage
      }
    });
  }

  asaasLogger.info("Asaas API request succeeded.", {
    ...logContext,
    status: response.status
  });

  return payload as TResponse;
}

function getAsaasBillingType(paymentMethod: PaymentMethod | undefined, billingCycle: BillingCycle) {
  const normalized = paymentMethod ?? (billingCycle === "monthly" ? "credit_card" : "pix");

  if (normalized === "pix") {
    return "PIX";
  }

  if (normalized === "boleto") {
    return "BOLETO";
  }

  return "CREDIT_CARD";
}

function getCheckoutChargeConfig(input: {
  billingCycle: BillingCycle;
  paymentMethod: PaymentMethod | undefined;
  planKey: PlanKey;
}) {
  const billingType = getAsaasBillingType(input.paymentMethod, input.billingCycle);

  if (input.billingCycle === "monthly") {
    return {
      billingType,
      chargeTypes: ["RECURRENT"],
      subscription: {
        cycle: "MONTHLY",
        nextDueDate: formatAsaasDate(new Date())
      },
      installment: undefined
    };
  }

  if (billingType === "CREDIT_CARD") {
    return {
      billingType,
      chargeTypes: ["DETACHED", "INSTALLMENT"],
      subscription: undefined,
      installment: {
        maxInstallmentCount: getAnnualInstallmentLimit(input.planKey)
      }
    };
  }

  return {
    billingType,
    chargeTypes: ["DETACHED"],
    subscription: undefined,
    installment: undefined
  };
}

function buildCheckoutUrls(input: CreateCheckoutInput) {
  return {
    successUrl: serverEnv.asaasSuccessUrl ?? input.successUrl,
    cancelUrl: serverEnv.asaasCancelUrl ?? input.cancelUrl
  };
}

async function findPreviousAsaasCustomerId(userId: string) {
  const sessions = await prisma.billingCheckoutSession.findMany({
    where: {
      userId,
      provider: "ASAAS"
    },
    select: {
      metadata: true
    },
    orderBy: {
      createdAt: "desc"
    },
    take: 20
  });

  for (const session of sessions) {
    const metadata = isRecord(session.metadata) ? session.metadata : null;
    const customerId = asTrimmedString(metadata?.asaasCustomerId);
    if (customerId) {
      return customerId;
    }
  }

  return null;
}

async function createOrUpdateAsaasCustomer(input: CreateCheckoutInput) {
  const customerPhone = normalizeAsaasPhone(input.customer.phone);
  const customerCpfCnpj = digitsOnly(input.customer.cpfCnpj);
  const baseBody: Record<string, unknown> = {
    name: input.customer.name,
    email: input.customer.email,
    cpfCnpj: customerCpfCnpj
  };
  const bodyWithPhone: Record<string, unknown> = customerPhone
    ? {
      ...baseBody,
      phone: customerPhone,
      mobilePhone: customerPhone
    }
    : baseBody;
  const context = {
    provider: "asaas" as const,
    asaasEnv: serverEnv.ASAAS_ENV,
    customerHasName: Boolean(input.customer.name.trim()),
    customerHasEmail: Boolean(input.customer.email.trim()),
    customerHasCpfCnpj: Boolean(customerCpfCnpj),
    customerHasPhone: Boolean(customerPhone)
  };
  const previousCustomerId = await findPreviousAsaasCustomerId(input.userId);

  if (previousCustomerId) {
    const updated = await fetchAsaasJson<AsaasCustomerResponse>({
      path: `/customers/${encodeURIComponent(previousCustomerId)}`,
      method: "PUT",
      body: bodyWithPhone,
      context
    }).catch(async (error) => {
      if (!customerPhone || !isAsaasInvalidPhoneError(error)) {
        return null;
      }

      asaasLogger.warn("Retrying Asaas customer update without phone.", context);
      return fetchAsaasJson<AsaasCustomerResponse>({
        path: `/customers/${encodeURIComponent(previousCustomerId)}`,
        method: "PUT",
        body: baseBody,
        context: {
          ...context,
          customerHasPhone: false
        }
      }).catch(() => null);
    });

    if (updated?.id) {
      return updated.id;
    }
  }

  const created = await fetchAsaasJson<AsaasCustomerResponse>({
    path: "/customers",
    method: "POST",
    body: bodyWithPhone,
    context
  }).catch(async (error) => {
    if (!customerPhone || !isAsaasInvalidPhoneError(error)) {
      throw error;
    }

    asaasLogger.warn("Retrying Asaas customer creation without phone.", context);
    return fetchAsaasJson<AsaasCustomerResponse>({
      path: "/customers",
      method: "POST",
      body: baseBody,
      context: {
        ...context,
        customerHasPhone: false
      }
    });
  });

  if (!created.id) {
    throw new AppError({
      message: "Asaas não retornou o cliente do checkout.",
      code: "ASAAS_CUSTOMER_ID_MISSING",
      statusCode: 502,
      exposeMessage: true
    });
  }

  return created.id;
}

function canAttachCustomerToCheckout(input: CreateCheckoutInput) {
  // Current checkout flow does not collect address fields required by Asaas
  // for attached customer checkouts in production.
  return false;
}

function extractCheckoutUrl(payload: AsaasCheckoutResponse) {
  return (
    asTrimmedString(payload.url) ??
    asTrimmedString(payload.checkoutUrl) ??
    asTrimmedString(payload.link) ??
    asTrimmedString(payload.invoiceUrl) ??
    asTrimmedString(payload.bankSlipUrl)
  );
}

function extractBoletoUrl(payload: AsaasCheckoutResponse) {
  return asTrimmedString(payload.bankSlipUrl) ?? asTrimmedString(payload.invoiceUrl);
}

function extractPixQrCode(payload: AsaasCheckoutResponse) {
  return asTrimmedString(payload.pixQrCode) ?? asTrimmedString(payload.encodedImage);
}

function extractPixCopyPaste(payload: AsaasCheckoutResponse) {
  return asTrimmedString(payload.pixCopyPaste) ?? asTrimmedString(payload.payload);
}

function getWebhookResource(payload: AsaasWebhookPayload) {
  if (isRecord(payload.payment)) {
    return payload.payment;
  }

  if (isRecord(payload.checkout)) {
    return payload.checkout;
  }

  if (isRecord(payload.subscription)) {
    return payload.subscription;
  }

  return {};
}

function sanitizeWebhookPayload(payload: AsaasWebhookPayload) {
  const resource = getWebhookResource(payload);

  return {
    event: asTrimmedString(payload.event),
    id: asTrimmedString(payload.id),
    resource: {
      id: asTrimmedString(resource.id),
      status: asTrimmedString(resource.status),
      customer: asTrimmedString(resource.customer),
      subscription: asTrimmedString(resource.subscription),
      externalReference: asTrimmedString(resource.externalReference),
      invoiceUrl: asTrimmedString(resource.invoiceUrl),
      bankSlipUrl: asTrimmedString(resource.bankSlipUrl),
      transactionReceiptUrl: asTrimmedString(resource.transactionReceiptUrl)
    }
  };
}

function getResourceInvoiceUrl(resource: Record<string, unknown>) {
  return (
    asTrimmedString(resource.invoiceUrl) ??
    asTrimmedString(resource.bankSlipUrl) ??
    asTrimmedString(resource.transactionReceiptUrl)
  );
}

async function resolveCheckoutSession(payload: AsaasWebhookPayload) {
  const resource = getWebhookResource(payload);
  const externalReference = asTrimmedString(resource.externalReference);
  const paymentId = asTrimmedString(resource.id);
  const subscriptionId = asTrimmedString(resource.subscription) ?? asTrimmedString(payload.subscription);
  const customerId = asTrimmedString(resource.customer);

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

  const sessions = await prisma.billingCheckoutSession.findMany({
    where: {
      provider: "ASAAS"
    },
    orderBy: {
      createdAt: "desc"
    },
    take: 500
  });

  return (
    sessions.find((session) => {
      const metadata = isRecord(session.metadata) ? session.metadata : null;
      return (
        asTrimmedString(metadata?.asaasPaymentId) === paymentId ||
        asTrimmedString(metadata?.asaasSubscriptionId) === subscriptionId ||
        asTrimmedString(metadata?.asaasCustomerId) === customerId
      );
    }) ?? null
  );
}

function getSessionBillingCycle(session: BillingCheckoutSession): BillingCycle {
  const metadata = isRecord(session.metadata) ? session.metadata : null;
  return asTrimmedString(metadata?.billingCycle) === "annual" ? "annual" : "monthly";
}

async function updateLatestUserSubscriptionStatus(input: {
  userId: string;
  status: SubscriptionStatus;
}) {
  const latestSubscription = await prisma.userSubscription.findFirst({
    where: {
      userId: input.userId
    },
    orderBy: {
      createdAt: "desc"
    },
    select: {
      id: true
    }
  });

  if (!latestSubscription) {
    return;
  }

  await prisma.userSubscription.update({
    where: {
      id: latestSubscription.id
    },
    data: {
      status: input.status,
      currentPeriodEnd: input.status === "CANCELED" ? new Date() : undefined
    }
  });
}

async function markSession(input: {
  session: BillingCheckoutSession;
  status: BillingCheckoutStatus;
  payload: AsaasWebhookPayload;
}) {
  const resource = getWebhookResource(input.payload);
  const paidAt = input.status === "APPROVED" ? new Date() : input.session.paidAt;
  const invoiceUrl = getResourceInvoiceUrl(resource);

  await prisma.billingCheckoutSession.update({
    where: {
      id: input.session.id
    },
    data: {
      status: input.status,
      paidAt,
      metadata: mergeSessionMetadata(input.session.metadata, {
        asaasPaymentId: asTrimmedString(resource.id),
        asaasSubscriptionId: asTrimmedString(resource.subscription),
        asaasCustomerId: asTrimmedString(resource.customer),
        providerInvoiceUrl: invoiceUrl,
        asaasRawStatus: asTrimmedString(resource.status)
      })
    }
  });
}

function timingSafeStringCompare(left: string, right: string) {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

function verifyWebhookToken(request: Request) {
  const expectedToken = serverEnv.asaasWebhookToken?.trim();
  if (!expectedToken) {
    return false;
  }

  const receivedToken =
    request.headers.get("asaas-access-token") ??
    request.headers.get("x-asaas-webhook-token") ??
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  return receivedToken ? timingSafeStringCompare(receivedToken, expectedToken) : false;
}

async function handleAsaasWebhookPayload(payload: AsaasWebhookPayload): Promise<WebhookResult> {
  const eventType = asTrimmedString(payload.event) ?? "unknown";
  const resource = getWebhookResource(payload);
  const externalId =
    asTrimmedString(payload.id) ??
    asTrimmedString(resource.id) ??
    asTrimmedString(resource.externalReference);

  const duplicate = externalId
    ? await prisma.billingWebhookEvent.findFirst({
      where: {
        provider: "ASAAS",
        eventType,
        externalId,
        processedAt: {
          not: null
        }
      },
      select: {
        id: true
      }
    })
    : null;

  const event = await prisma.billingWebhookEvent.create({
    data: {
      provider: "ASAAS",
      eventType,
      externalId,
      payload: toPrismaJsonValue(sanitizeWebhookPayload(payload))
    }
  });

  if (duplicate) {
    const duplicateSession = await resolveCheckoutSession(payload);

    await prisma.billingWebhookEvent.update({
      where: {
        id: event.id
      },
      data: {
        userId: duplicateSession?.userId ?? null,
        processedAt: new Date()
      }
    });

    return {
      processed: false,
      reason: "duplicate_event",
      checkoutSessionId: duplicateSession?.id,
      status: duplicateSession?.status,
      provider: "ASAAS"
    };
  }

  let result: WebhookResult = {
    processed: false,
    reason: "ignored_event_type",
    provider: "ASAAS"
  };

  const session = await resolveCheckoutSession(payload);

  if (!session) {
    result = {
      processed: false,
      reason: "session_not_found",
      provider: "ASAAS"
    };
  } else if (PAID_EVENTS.has(eventType)) {
    if (session.status !== "APPROVED") {
      const periodStart = new Date();
      const metadata = isRecord(session.metadata) ? session.metadata : {};
      await changeUserPlan(session.userId, session.planKey, {
        periodStart,
        periodEnd: addBillingPeriod(periodStart, getSessionBillingCycle(session)),
        status: "ACTIVE",
        provider: "ASAAS",
        billingCycle: getSessionBillingCycle(session),
        paymentMethod:
          asTrimmedString(metadata.paymentMethod) === "pix" ||
          asTrimmedString(metadata.paymentMethod) === "boleto" ||
          asTrimmedString(metadata.paymentMethod) === "credit_card"
            ? (asTrimmedString(metadata.paymentMethod) as PaymentMethod)
            : undefined,
        providerCustomerId:
          asTrimmedString(resource.customer) ?? asTrimmedString(metadata.asaasCustomerId),
        providerPaymentId: asTrimmedString(resource.id) ?? asTrimmedString(metadata.asaasPaymentId),
        providerSubscriptionId:
          asTrimmedString(resource.subscription) ?? asTrimmedString(metadata.asaasSubscriptionId),
        providerInvoiceUrl:
          getResourceInvoiceUrl(resource) ?? asTrimmedString(metadata.providerInvoiceUrl),
        amountCents: session.amountCents
      });
    }

    await markSession({
      session,
      status: "APPROVED",
      payload
    });

    result = {
      processed: true,
      checkoutSessionId: session.id,
      status: "APPROVED",
      provider: "ASAAS"
    };
  } else if (OVERDUE_EVENTS.has(eventType)) {
    await markSession({
      session,
      status: "REJECTED",
      payload
    });
    await updateLatestUserSubscriptionStatus({
      userId: session.userId,
      status: "PAST_DUE"
    });

    result = {
      processed: true,
      checkoutSessionId: session.id,
      status: "REJECTED",
      provider: "ASAAS"
    };
  } else if (CANCELED_EVENTS.has(eventType)) {
    await markSession({
      session,
      status: "CANCELED",
      payload
    });
    await updateLatestUserSubscriptionStatus({
      userId: session.userId,
      status: "CANCELED"
    });

    result = {
      processed: true,
      checkoutSessionId: session.id,
      status: "CANCELED",
      provider: "ASAAS"
    };
  }

  await prisma.billingWebhookEvent.update({
    where: {
      id: event.id
    },
    data: {
      userId: session?.userId ?? null,
      processedAt: new Date()
    }
  });

  if (!result.processed) {
    asaasLogger.warn("Asaas webhook processed without billing state change.", {
      eventId: event.id,
      eventType,
      reason: result.reason
    });
  }

  return result;
}

export class AsaasBillingProvider implements BillingProvider {
  async createCheckout(input: CreateCheckoutInput) {
    const billingCycle = input.billingCycle === "annual" ? "annual" : "monthly";
    const amountCents = getPlanPriceCents({
      planKey: input.plan.key,
      priceMonthlyCents: input.plan.priceMonthlyCents,
      billingCycle
    });
    const paymentMethod = input.paymentMethod ?? (billingCycle === "monthly" ? "credit_card" : "pix");
    const externalReference = `lc_${input.userId}_${input.planKey}_${randomUUID()}`;
    const checkoutUrls = buildCheckoutUrls(input);
    const checkoutSession = await prisma.billingCheckoutSession.create({
      data: {
        userId: input.userId,
        provider: "ASAAS",
        planKey: input.planKey,
        amountCents,
        currency: "BRL",
        externalReference,
        status: "PENDING",
        metadata: toPrismaJsonValue({
          billingCycle,
          paymentMethod,
          amountCents
        })
      }
    });

    try {
      const shouldAttachCustomer = canAttachCustomerToCheckout(input);
      const asaasCustomerId = shouldAttachCustomer
        ? await createOrUpdateAsaasCustomer(input)
        : null;
      const chargeConfig = getCheckoutChargeConfig({
        billingCycle,
        paymentMethod,
        planKey: input.planKey
      });
      const installmentLimit =
        billingCycle === "annual" && paymentMethod === "credit_card"
          ? getAnnualInstallmentLimit(input.planKey)
          : null;
      if (!shouldAttachCustomer) {
        asaasLogger.warn("Asaas checkout will collect missing customer phone.", {
          provider: "asaas",
          asaasEnv: serverEnv.ASAAS_ENV,
          planKey: input.planKey,
          billingCycle,
          paymentMethod,
          amountCents,
          installments: installmentLimit,
          endpoint: "/checkouts",
          hasCustomerId: false,
          hasCustomerData: false,
          customerHasName: Boolean(input.customer.name.trim()),
          customerHasEmail: Boolean(input.customer.email.trim()),
          customerHasCpfCnpj: Boolean(digitsOnly(input.customer.cpfCnpj)),
          customerHasPhone: false
        });
      }
      const checkoutPayload: Record<string, unknown> = {
        billingTypes: [chargeConfig.billingType],
        chargeTypes: chargeConfig.chargeTypes,
        minutesToExpire: 1440,
        externalReference,
        callback: {
          cancelUrl: checkoutUrls.cancelUrl,
          expiredUrl: checkoutUrls.cancelUrl,
          successUrl: checkoutUrls.successUrl
        },
        items: [
          {
            name: `Plano ${input.plan.name} ${billingCycle === "annual" ? "Anual" : "Mensal"}`,
            description: "Assinatura LicitaCheck",
            quantity: 1,
            value: centsToDecimal(amountCents)
          }
        ]
      };

      if (shouldAttachCustomer) {
        checkoutPayload.customer = asaasCustomerId;
      }

      if (chargeConfig.subscription) {
        checkoutPayload.subscription = chargeConfig.subscription;
      }

      if (chargeConfig.installment) {
        checkoutPayload.installment = chargeConfig.installment;
      }

      if (serverEnv.asaasWalletId) {
        checkoutPayload.walletId = serverEnv.asaasWalletId;
      }

      const asaasCheckout = await fetchAsaasJson<AsaasCheckoutResponse>({
        path: "/checkouts",
        method: "POST",
        body: checkoutPayload,
        context: {
          planKey: input.planKey,
          billingCycle,
          paymentMethod,
          amountCents,
          installments: installmentLimit,
          hasCustomerId: shouldAttachCustomer,
          hasCustomerData: false,
          customerHasName: Boolean(input.customer.name.trim()),
          customerHasEmail: Boolean(input.customer.email.trim()),
          customerHasCpfCnpj: Boolean(digitsOnly(input.customer.cpfCnpj)),
          customerHasPhone: Boolean(normalizeAsaasPhone(input.customer.phone))
        }
      });
      const asaasCheckoutId = asTrimmedString(asaasCheckout.id);
      const checkoutUrl = extractCheckoutUrl(asaasCheckout);
      const boletoUrl = extractBoletoUrl(asaasCheckout);
      const pixQrCode = extractPixQrCode(asaasCheckout);
      const pixCopyPaste = extractPixCopyPaste(asaasCheckout);

      if (!asaasCheckoutId || (!checkoutUrl && !boletoUrl && !pixQrCode && !pixCopyPaste)) {
        throw new AppError({
          message: "Asaas não retornou dados de pagamento.",
          code: "ASAAS_CHECKOUT_URL_MISSING",
          statusCode: 502,
          exposeMessage: true
        });
      }

      await prisma.billingCheckoutSession.update({
        where: {
          id: checkoutSession.id
        },
        data: {
          providerCheckoutId: asaasCheckoutId,
          initPoint: checkoutUrl ?? boletoUrl ?? null,
          metadata: mergeSessionMetadata(checkoutSession.metadata, {
            billingCycle,
            paymentMethod,
            amountCents,
            asaasCheckoutId,
            asaasCustomerId,
            asaasPaymentId: asTrimmedString(asaasCheckout.payment),
            asaasSubscriptionId: asTrimmedString(asaasCheckout.subscription),
            providerInvoiceUrl: checkoutUrl ?? boletoUrl,
            boletoUrl,
            pixQrCode: pixQrCode ? "present" : null,
            pixCopyPaste: pixCopyPaste ? "present" : null,
            installmentLimit
          })
        }
      });

      return {
        provider: "asaas" as const,
        checkoutUrl: checkoutUrl ?? undefined,
        invoiceUrl: checkoutUrl ?? undefined,
        paymentId: asTrimmedString(asaasCheckout.payment) ?? undefined,
        subscriptionId: asTrimmedString(asaasCheckout.subscription) ?? undefined,
        pixQrCode: pixQrCode ?? undefined,
        pixCopyPaste: pixCopyPaste ?? undefined,
        boletoUrl: boletoUrl ?? undefined,
        bankSlipUrl: boletoUrl ?? undefined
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

  async handleWebhook(request: Request) {
    if (!verifyWebhookToken(request)) {
      throw new AppError({
        message: "Webhook Asaas não autorizado.",
        code: "ASAAS_WEBHOOK_UNAUTHORIZED",
        statusCode: 401,
        exposeMessage: true
      });
    }

    const payload = (await request.json().catch(() => null)) as AsaasWebhookPayload | null;

    if (!payload || !isRecord(payload)) {
      throw new AppError({
        message: "Payload Asaas inválido.",
        code: "ASAAS_WEBHOOK_INVALID_PAYLOAD",
        statusCode: 400,
        exposeMessage: true
      });
    }

    return handleAsaasWebhookPayload(payload);
  }
}
