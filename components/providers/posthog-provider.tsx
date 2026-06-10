"use client";

import type posthogJs from "posthog-js";
import { PostHogProvider as PHProvider, usePostHog } from "posthog-js/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, Suspense, useState } from "react";

import { useCookiePreferences } from "@/components/public/cookie-consent-banner";

function PostHogPageView() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const ph = usePostHog();

  useEffect(() => {
    if (pathname && ph) {
      let url = window.origin + pathname;
      const search = searchParams?.toString() ?? "";
      if (search) {
        url += `?${search}`;
      }
      ph.capture("$pageview", { $current_url: url });
    }
  }, [pathname, searchParams, ph]);

  return null;
}

type PostHogProviderProps = Readonly<{
  children: React.ReactNode;
  nonce?: string;
}>;

export function PostHogProvider({ children }: PostHogProviderProps) {
  const prefs = useCookiePreferences();
  const [posthogClient, setPosthogClient] = useState<typeof posthogJs | null>(null);

  useEffect(() => {
    // LGPD: analytics só inicializa após consentimento explícito para a categoria "analytics".
    // Sem consentimento registrado, nenhuma captura é iniciada.
    const analyticsAllowed = prefs?.analytics === true;
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;

    if (!analyticsAllowed || !key) {
      // Sem consentimento: garante que qualquer instância previamente carregada pare de capturar.
      if (posthogClient) {
        try {
          posthogClient.opt_out_capturing();
        } catch {
          // Instância pode ainda não estar pronta.
        }
      }
      return;
    }

    // Carregamento lazy do SDK pesado (~150KB) só após consentimento.
    let cancelled = false;
    import("posthog-js")
      .then((module) => {
        if (cancelled) return;
        const client = module.default;
        client.init(key, {
          api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
          person_profiles: "identified_only",
          capture_pageview: false,
          capture_pageleave: true,
        });
        client.opt_in_capturing();
        setPosthogClient(client);
      })
      .catch((error) => {
        // Falha ao carregar o SDK: aplicação segue funcionando sem analytics.
        if (process.env.NODE_ENV !== "production") {
          console.warn("[posthog] falha ao carregar SDK:", error);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [prefs, posthogClient]);

  if (!posthogClient) {
    // Sem SDK carregado (sem consentimento ou ainda inicializando): renderiza children direto.
    return <Suspense fallback={null}>{children}</Suspense>;
  }

  return (
    <PHProvider client={posthogClient}>
      <Suspense fallback={null}>
        <PostHogPageView />
      </Suspense>
      {children}
    </PHProvider>
  );
}
