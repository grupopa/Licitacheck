"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { formatCurrencyBRL } from "@/lib/format";
import type { BillingCycle, PaymentMethod } from "@/server/billing/plan-catalog";

type StripeEmbeddedCheckoutInstance = {
  mount: (target: string | HTMLElement) => void;
  unmount: () => void;
  destroy?: () => void;
};

type StripeEmbeddedClient = {
  initEmbeddedCheckout: (input: {
    fetchClientSecret: () => Promise<string>;
  }) => Promise<StripeEmbeddedCheckoutInstance>;
};

declare global {
  interface Window {
    Stripe?: (publishableKey: string) => StripeEmbeddedClient;
  }
}

const STRIPE_JS_URL = "https://js.stripe.com/v3/";
let stripeScriptPromise: Promise<void> | null = null;

type PaymentResult = {
  pixQrCode?: string | null;
  pixCopyPaste?: string | null;
  boletoUrl?: string | null;
  bankSlipUrl?: string | null;
  paymentId?: string | null;
};

function loadStripeScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Stripe indisponivel no servidor."));
  }

  if (window.Stripe) {
    return Promise.resolve();
  }

  if (stripeScriptPromise) {
    return stripeScriptPromise;
  }

  stripeScriptPromise = new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>('script[data-stripe-js="v3"]');
    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(), { once: true });
      existingScript.addEventListener("error", () => reject(new Error("Falha ao carregar Stripe.js.")), {
        once: true
      });
      return;
    }

    const script = document.createElement("script");
    script.src = STRIPE_JS_URL;
    script.async = true;
    script.dataset.stripeJs = "v3";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Falha ao carregar Stripe.js."));
    document.head.appendChild(script);
  });

  return stripeScriptPromise;
}

export function SubscribePlanButton({
  planKey,
  label = "Assinar plano",
  billingCycle = "monthly",
  planName,
  amountCents
}: {
  planKey: "STARTER" | "PRO" | "ENTERPRISE";
  label?: string;
  billingCycle?: BillingCycle;
  planName?: string;
  amountCents?: number;
}) {
  const [loading, setLoading] = useState(false);
  const [initializingEmbeddedCheckout, setInitializingEmbeddedCheckout] = useState(false);
  const [embeddedClientSecret, setEmbeddedClientSecret] = useState<string | null>(null);
  const [embeddedOpen, setEmbeddedOpen] = useState(false);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [paymentResult, setPaymentResult] = useState<PaymentResult | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("credit_card");
  const [error, setError] = useState<string | null>(null);
  const embeddedContainerRef = useRef<HTMLDivElement | null>(null);
  const embeddedContainerIdRef = useRef(
    `stripe-embedded-checkout-${planKey.toLowerCase()}-${Math.random().toString(36).slice(2, 10)}`
  );
  const stripePublishableKey = useMemo(
    () => process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "",
    []
  );

  async function handleCheckout(selectedPaymentMethod: PaymentMethod) {
    try {
      setLoading(true);
      setError(null);

      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          planKey,
          uiMode: "redirect",
          billingCycle,
          paymentMethod: selectedPaymentMethod
        })
      });

      const payload = (await response.json().catch(() => ({}))) as {
        checkoutUrl?: string;
        invoiceUrl?: string | null;
        clientSecret?: string | null;
        paymentId?: string | null;
        pixQrCode?: string | null;
        pixCopyPaste?: string | null;
        boletoUrl?: string | null;
        bankSlipUrl?: string | null;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Nao foi possivel iniciar o checkout.");
        return;
      }

      if (payload.clientSecret) {
        setPaymentDialogOpen(false);
        setEmbeddedClientSecret(payload.clientSecret);
        setEmbeddedOpen(true);
        return;
      }

      const redirectUrl = payload.checkoutUrl ?? payload.invoiceUrl;

      if (redirectUrl) {
        window.location.href = redirectUrl;
        return;
      }

      if (payload.pixQrCode || payload.pixCopyPaste || payload.boletoUrl || payload.bankSlipUrl) {
        setPaymentResult({
          paymentId: payload.paymentId ?? null,
          pixQrCode: payload.pixQrCode ?? null,
          pixCopyPaste: payload.pixCopyPaste ?? null,
          boletoUrl: payload.boletoUrl ?? null,
          bankSlipUrl: payload.bankSlipUrl ?? null
        });
        setPaymentDialogOpen(true);
        return;
      }

      setError("Checkout indisponivel no momento. Tente novamente em instantes.");
    } catch {
      setError("Falha de comunicacao ao abrir checkout.");
    } finally {
      setLoading(false);
    }
  }

  function openPaymentDialog() {
    setPaymentMethod(billingCycle === "monthly" ? "credit_card" : "pix");
    setPaymentResult(null);
    setError(null);
    setPaymentDialogOpen(true);
  }

  function confirmPaymentMethod() {
    void handleCheckout(paymentMethod);
  }

  useEffect(() => {
    if (!embeddedOpen || !embeddedClientSecret) {
      return;
    }

    let mounted = true;
    let embeddedInstance: StripeEmbeddedCheckoutInstance | null = null;
    const hostElement = embeddedContainerRef.current;

    const mountCheckout = async () => {
      try {
        setInitializingEmbeddedCheckout(true);
        if (!stripePublishableKey) {
          throw new Error(
            "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY nao configurada para checkout embutido."
          );
        }

        await loadStripeScript();

        if (!mounted) {
          return;
        }

        const stripeFactory = window.Stripe;
        if (!stripeFactory) {
          throw new Error("Stripe.js nao foi inicializado.");
        }

        const stripe = stripeFactory(stripePublishableKey);
        embeddedInstance = await stripe.initEmbeddedCheckout({
          fetchClientSecret: async () => embeddedClientSecret
        });

        if (!mounted || !hostElement) {
          return;
        }

        embeddedInstance.mount(`#${embeddedContainerIdRef.current}`);
      } catch (mountError) {
        setError(
          mountError instanceof Error
            ? mountError.message
            : "Nao foi possivel carregar o checkout embutido."
        );
      } finally {
        if (mounted) {
          setInitializingEmbeddedCheckout(false);
        }
      }
    };

    void mountCheckout();

    return () => {
      mounted = false;
      if (embeddedInstance?.destroy) {
        embeddedInstance.destroy();
      } else {
        embeddedInstance?.unmount();
      }

      if (hostElement) {
        hostElement.innerHTML = "";
      }
    };
  }, [embeddedClientSecret, embeddedOpen, stripePublishableKey]);

  function closeEmbeddedCheckout() {
    setEmbeddedOpen(false);
    setEmbeddedClientSecret(null);
    setInitializingEmbeddedCheckout(false);
  }

  const pixImageSrc = paymentResult?.pixQrCode
    ? paymentResult.pixQrCode.startsWith("data:")
      ? paymentResult.pixQrCode
      : `data:image/png;base64,${paymentResult.pixQrCode}`
    : null;

  return (
    <div className="space-y-2">
      <Button onClick={openPaymentDialog} className="w-full" disabled={loading}>
        {loading ? "Abrindo pagamento..." : label}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {paymentDialogOpen ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 sm:p-6">
          <div className="w-full max-w-lg overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-2xl">
            <div className="border-b border-slate-200 px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Checkout seguro
              </p>
              <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-lg font-semibold text-foreground">
                    {planName ?? "Plano LicitaCheck"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {billingCycle === "annual" ? "Ciclo anual" : "Ciclo mensal"}
                  </p>
                </div>
                {typeof amountCents === "number" ? (
                  <p className="text-xl font-semibold text-foreground">
                    {formatCurrencyBRL(amountCents)}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-4 px-5 py-5">
              <div>
                <p className="text-sm font-semibold text-card-foreground">Forma de pagamento</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {[
                    { key: "credit_card", label: "Cartão" },
                    { key: "pix", label: "PIX" },
                    { key: "boleto", label: "Boleto" }
                  ].map((method) => {
                    const isActive = paymentMethod === method.key;

                    return (
                      <button
                        key={method.key}
                        type="button"
                        onClick={() => setPaymentMethod(method.key as PaymentMethod)}
                        className={`rounded-2xl border px-4 py-3 text-sm font-semibold transition ${
                          isActive
                            ? "border-slate-950 bg-slate-950 text-foreground shadow-sm"
                            : "border-slate-200 bg-white text-muted-foreground hover:bg-slate-50"
                        }`}
                      >
                        {method.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm text-muted-foreground">
                {billingCycle === "annual" ? (
                  <p>Plano anual disponível no PIX à vista ou cartão parcelado sem juros.</p>
                ) : (
                  <p>Mensalidade recorrente com checkout seguro.</p>
                )}
                <p>O acesso é liberado automaticamente após confirmação do pagamento.</p>
                <p>Pagamentos processados com segurança.</p>
              </div>

              {paymentResult ? (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-4 py-4">
                  <p className="text-sm font-semibold text-card-foreground">Pagamento gerado</p>
                  {pixImageSrc ? (
                    <Image
                      src={pixImageSrc}
                      alt="QR Code PIX"
                      width={160}
                      height={160}
                      unoptimized
                      className="mx-auto h-40 w-40 rounded-xl border border-slate-200 bg-white p-2"
                    />
                  ) : null}
                  {paymentResult.pixCopyPaste ? (
                    <textarea
                      readOnly
                      value={paymentResult.pixCopyPaste}
                      className="min-h-24 w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-muted-foreground"
                    />
                  ) : null}
                  {paymentResult.boletoUrl || paymentResult.bankSlipUrl ? (
                    <Button asChild className="w-full">
                      <a
                        href={paymentResult.boletoUrl ?? paymentResult.bankSlipUrl ?? "#"}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Abrir boleto
                      </a>
                    </Button>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPaymentDialogOpen(false)}
                  disabled={loading}
                >
                  Cancelar
                </Button>
                {paymentResult ? null : (
                  <Button type="button" onClick={confirmPaymentMethod} disabled={loading}>
                    {loading ? "Abrindo pagamento..." : "Continuar para pagamento"}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {embeddedOpen ? (
        <div className="fixed inset-0 z-[100] bg-slate-950/70 p-3 sm:p-6">
          <div className="mx-auto flex h-full max-w-5xl flex-col overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  Checkout seguro
                </p>
                <p className="mt-1 text-sm font-semibold text-card-foreground">
                  Pagamento integrado
                </p>
              </div>
              <Button type="button" variant="outline" onClick={closeEmbeddedCheckout}>
                Fechar
              </Button>
            </div>

            <div className="flex-1 overflow-auto bg-slate-50/70 p-3 sm:p-6">
              {initializingEmbeddedCheckout ? (
                <div className="rounded-[18px] border border-slate-200 bg-white px-4 py-5 text-sm text-muted-foreground">
                  Carregando checkout seguro...
                </div>
              ) : null}
              <div
                id={embeddedContainerIdRef.current}
                ref={embeddedContainerRef}
                className="min-h-[520px] rounded-[18px] bg-white"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
