"use client";

import posthog from "posthog-js";
import { PostHogProvider as PHProvider, usePostHog } from "posthog-js/react";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, Suspense } from "react";

import { useCookiePreferences } from "@/components/public/cookie-consent-banner";

function PostHogPageView() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const ph = usePostHog();

  useEffect(() => {
    if (pathname && ph) {
      let url = window.origin + pathname;
      const search = searchParams.toString();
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

  useEffect(() => {
    // LGPD: analytics só inicializa após consentimento explícito para a categoria "analytics".
    // Sem consentimento registrado, nenhuma captura é iniciada.
    const analyticsAllowed = prefs?.analytics === true;
    const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;

    if (!analyticsAllowed || !key) {
      // Desliga captura se o usuário não consentiu ou revogou
      try {
        if ((posthog as any).__loaded) {
          posthog.opt_out_capturing();
        }
      } catch {
        // Instância pode ainda não estar carregada
      }
      return;
    }

    posthog.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
      person_profiles: "identified_only",
      capture_pageview: false,
      capture_pageleave: true,
    });

    posthog.opt_in_capturing();
  }, [prefs]);

  return (
    <PHProvider client={posthog}>
      <Suspense fallback={null}>
        <PostHogPageView />
      </Suspense>
      {children}
    </PHProvider>
  );
}
