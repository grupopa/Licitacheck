"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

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
  label = "Assinar plano"
}: {
  planKey: "STARTER" | "PRO" | "ENTERPRISE";
  label?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [initializingEmbeddedCheckout, setInitializingEmbeddedCheckout] = useState(false);
  const [embeddedClientSecret, setEmbeddedClientSecret] = useState<string | null>(null);
  const [embeddedOpen, setEmbeddedOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const embeddedContainerRef = useRef<HTMLDivElement | null>(null);
  const embeddedContainerIdRef = useRef(
    `stripe-embedded-checkout-${planKey.toLowerCase()}-${Math.random().toString(36).slice(2, 10)}`
  );
  const stripePublishableKey = useMemo(
    () => process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() ?? "",
    []
  );

  async function handleCheckout() {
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
          uiMode: "redirect"
        })
      });

      const payload = (await response.json().catch(() => ({}))) as {
        checkoutUrl?: string;
        clientSecret?: string | null;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Nao foi possivel iniciar o checkout.");
        return;
      }

      if (payload.clientSecret) {
        setEmbeddedClientSecret(payload.clientSecret);
        setEmbeddedOpen(true);
        return;
      }

      if (payload.checkoutUrl) {
        window.location.href = payload.checkoutUrl;
        return;
      }

      setError("Checkout indisponivel no momento. Tente novamente em instantes.");
    } catch {
      setError("Falha de comunicacao ao abrir checkout.");
    } finally {
      setLoading(false);
    }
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

  return (
    <div className="space-y-2">
      <Button onClick={handleCheckout} className="w-full" disabled={loading}>
        {loading ? "Abrindo pagamento..." : label}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {embeddedOpen ? (
        <div className="fixed inset-0 z-[100] bg-slate-950/70 p-3 sm:p-6">
          <div className="mx-auto flex h-full max-w-5xl flex-col overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                  Checkout seguro
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  Pagamento integrado
                </p>
              </div>
              <Button type="button" variant="outline" onClick={closeEmbeddedCheckout}>
                Fechar
              </Button>
            </div>

            <div className="flex-1 overflow-auto bg-slate-50/70 p-3 sm:p-6">
              {initializingEmbeddedCheckout ? (
                <div className="rounded-[18px] border border-slate-200 bg-white px-4 py-5 text-sm text-slate-600">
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
