import type { BillingCheckoutStatus, PaymentProvider, PlanKey } from "@prisma/client";

import type { BillingCycle, PaymentMethod } from "@/server/billing/plan-catalog";

export type BillingProviderName = "asaas" | "stripe";

export type BillingPlanSnapshot = {
  key: PlanKey;
  name: string;
  priceMonthlyCents: number;
};

export type BillingCustomerInput = {
  name: string;
  email: string;
  cpfCnpj?: string;
  phone?: string;
};

export type CreateCheckoutInput = {
  userId: string;
  planKey: PlanKey;
  billingCycle: BillingCycle;
  paymentMethod?: PaymentMethod;
  customer: BillingCustomerInput;
  successUrl: string;
  cancelUrl: string;
  plan: BillingPlanSnapshot;
};

export type CreateCheckoutResult = {
  provider: BillingProviderName;
  checkoutUrl?: string;
  invoiceUrl?: string;
  clientSecret?: string | null;
  paymentId?: string;
  subscriptionId?: string;
  pixQrCode?: string;
  pixCopyPaste?: string;
  boletoUrl?: string;
  bankSlipUrl?: string;
};

export type WebhookResult = {
  processed: boolean;
  reason?: string;
  checkoutSessionId?: string;
  status?: BillingCheckoutStatus;
  provider: PaymentProvider;
};

export type BillingProvider = {
  createCheckout(input: CreateCheckoutInput): Promise<CreateCheckoutResult>;
  handleWebhook(request: Request): Promise<WebhookResult>;
};
