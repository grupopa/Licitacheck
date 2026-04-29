import { AppError } from "@/server/errors/app-error";
import {
  createStripeCheckout,
  processStripeWebhook
} from "@/server/services/billing/stripe-billing-service";
import type {
  BillingProvider,
  CreateCheckoutInput
} from "@/server/services/billing/providers/types";

export class StripeBillingProvider implements BillingProvider {
  async createCheckout(input: CreateCheckoutInput) {
    const checkout = await createStripeCheckout({
      userId: input.userId,
      payerEmail: input.customer.email,
      plan: input.plan,
      uiMode: "redirect",
      billingCycle: input.billingCycle
    });

    return {
      provider: "stripe" as const,
      checkoutUrl: checkout.checkoutUrl ?? undefined,
      clientSecret: checkout.clientSecret ?? null
    };
  }

  async handleWebhook(request: Request) {
    const payloadText = await request.text();
    return processStripeWebhook({
      payloadText
    });
  }
}

export function createUnsupportedStripeWebhookProvider(): BillingProvider {
  return {
    async createCheckout() {
      throw new AppError({
        message: "Stripe nao configurada para checkout.",
        code: "STRIPE_PROVIDER_NOT_CONFIGURED",
        statusCode: 503,
        exposeMessage: true
      });
    },
    async handleWebhook() {
      return {
        processed: false,
        reason: "stripe_provider_not_configured",
        provider: "STRIPE" as const
      };
    }
  };
}
