import { serverEnv } from "@/server/config/env";
import { AsaasBillingProvider } from "@/server/services/billing/providers/asaas-provider";
import {
  createUnsupportedStripeWebhookProvider,
  StripeBillingProvider
} from "@/server/services/billing/providers/stripe-provider";
import type {
  BillingProvider,
  BillingProviderName
} from "@/server/services/billing/providers/types";

export function getBillingProviderName(): BillingProviderName {
  return serverEnv.billingProvider === "stripe" ? "stripe" : "asaas";
}

export function getBillingProvider(): BillingProvider {
  const providerName = getBillingProviderName();

  if (providerName === "stripe") {
    return serverEnv.STRIPE_CHECKOUT_ENABLED
      ? new StripeBillingProvider()
      : createUnsupportedStripeWebhookProvider();
  }

  return new AsaasBillingProvider();
}
