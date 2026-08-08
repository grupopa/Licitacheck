import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { getBillingProvider } from "@/server/services/billing/payment-provider-factory";

const checkoutPayloadSchema = z.object({
  planKey: z.enum(["STARTER", "PRO", "ENTERPRISE"]),
  uiMode: z.enum(["redirect", "embedded"]).optional(),
  billingCycle: z.enum(["monthly", "annual"]).default("monthly"),
  paymentMethod: z.enum(["credit_card", "pix", "boleto"]).optional()
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = checkoutPayloadSchema.parse(await request.json());

    if (user.subscription?.plan?.key === payload.planKey) {
      throw new AppError({
        message: "Você já está neste plano.",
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

    const billingProfile = await prisma.user.findUnique({
      where: {
        id: user.id
      },
      select: {
        name: true,
        email: true,
        phone: true,
        companyName: true,
        billingEmail: true,
        billingDocument: true,
        businessProfile: {
          select: {
            cnpj: true,
            companyName: true,
            tradeName: true
          }
        }
      }
    });

    const customerName =
      billingProfile?.companyName?.trim() ||
      billingProfile?.businessProfile?.companyName?.trim() ||
      billingProfile?.businessProfile?.tradeName?.trim() ||
      billingProfile?.name?.trim() ||
      user.name;
    const customerEmail = billingProfile?.billingEmail?.trim() || billingProfile?.email || user.email;
    const customerDocument =
      billingProfile?.billingDocument?.trim() || billingProfile?.businessProfile?.cnpj?.trim();
    const provider = getBillingProvider();
    const checkout = await provider.createCheckout({
      userId: user.id,
      planKey: payload.planKey,
      plan,
      billingCycle: payload.billingCycle,
      paymentMethod: payload.paymentMethod,
      customer: {
        name: customerName,
        email: customerEmail,
        cpfCnpj: customerDocument,
        phone: billingProfile?.phone ?? undefined
      },
      successUrl: `${new URL(request.url).origin}/account?billing=success`,
      cancelUrl: `${new URL(request.url).origin}/pricing?billing=cancelled`
    });

    return NextResponse.json(
      {
        ok: true,
        checkoutUrl: checkout.checkoutUrl,
        invoiceUrl: checkout.invoiceUrl ?? null,
        clientSecret: checkout.clientSecret ?? null,
        provider: checkout.provider,
        paymentId: checkout.paymentId ?? null,
        subscriptionId: checkout.subscriptionId ?? null,
        pixQrCode: checkout.pixQrCode ?? null,
        pixCopyPaste: checkout.pixCopyPaste ?? null,
        boletoUrl: checkout.boletoUrl ?? null,
        bankSlipUrl: checkout.bankSlipUrl ?? null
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
