import { NextResponse } from "next/server";

import { handleApiRouteError } from "@/server/http/api-response";
import { AsaasBillingProvider } from "@/server/services/billing/providers/asaas-provider";

export async function POST(request: Request) {
  try {
    const provider = new AsaasBillingProvider();
    const result = await provider.handleWebhook(request);

    return NextResponse.json(
      {
        ok: true,
        processed: result.processed,
        reason: result.reason ?? null,
        checkoutSessionId: result.checkoutSessionId ?? null,
        status: result.status ?? null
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
      route: "POST /api/billing/asaas/webhook",
      fallbackMessage: "Nao foi possivel processar webhook do Asaas."
    });
  }
}
