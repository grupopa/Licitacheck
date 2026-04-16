import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { createStripeCheckout } from "@/server/services/billing/stripe-billing-service";

const checkoutPayloadSchema = z.object({
  planKey: z.enum(["STARTER", "PRO", "ENTERPRISE"]),
  uiMode: z.enum(["redirect", "embedded"]).optional()
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = checkoutPayloadSchema.parse(await request.json());

    if (user.subscription.plan.key === payload.planKey) {
      throw new AppError({
        message: "Voce ja esta neste plano.",
        code: "PLAN_ALREADY_ACTIVE",
        statusCode: 400,
        exposeMessage: true
      });
    }

    const plan = await prisma.plan.findUnique({
      where: {
        key: payload.planKey
      },
      select: {
        key: true,
        name: true,
        priceMonthlyCents: true
      }
    });

    if (!plan) {
      throw new AppError({
        message: "Plano nao encontrado.",
        code: "PLAN_NOT_FOUND",
        statusCode: 404
      });
    }

    const checkout = await createStripeCheckout({
      userId: user.id,
      payerEmail: user.email,
      plan,
      uiMode: payload.uiMode
    });

    return NextResponse.json(
      {
        ok: true,
        checkoutUrl: checkout.checkoutUrl,
        clientSecret: checkout.clientSecret ?? null
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "P2021"
    ) {
      return NextResponse.json(
        {
          error:
            "Estrutura de banco desatualizada para cobranca. Execute prisma db push no ambiente."
        },
        {
          status: 500
        }
      );
    }

    return handleApiRouteError({
      error,
      route: "POST /api/billing/checkout",
      fallbackMessage: "Nao foi possivel iniciar o checkout."
    });
  }
}
