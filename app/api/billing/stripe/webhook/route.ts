import { NextResponse } from "next/server";

import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  processStripeWebhook,
  verifyStripeWebhookSignature
} from "@/server/services/billing/stripe-billing-service";

export async function POST(request: Request) {
  try {
    if (!serverEnv.STRIPE_CHECKOUT_ENABLED) {
      return NextResponse.json(
        {
          error: "Checkout Stripe desabilitado."
        },
        {
          status: 503
        }
      );
    }

    if (!serverEnv.stripeWebhookSecret) {
      return NextResponse.json(
        {
          error: "Webhook Stripe nao configurado."
        },
        {
          status: 500
        }
      );
    }

    const payloadText = await request.text();
    const signatureHeader = request.headers.get("stripe-signature");
    const signatureValid = verifyStripeWebhookSignature({
      payloadText,
      signatureHeader
    });

    if (!signatureValid) {
      return NextResponse.json(
        {
          error: "Nao autorizado."
        },
        {
          status: 401
        }
      );
    }

    const result = await processStripeWebhook({
      payloadText
    });

    return NextResponse.json(
      {
        ok: true,
        processed: result.processed,
        reason: result.reason ?? null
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
      route: "POST /api/billing/stripe/webhook",
      fallbackMessage: "Falha ao processar webhook de pagamento."
    });
  }
}
