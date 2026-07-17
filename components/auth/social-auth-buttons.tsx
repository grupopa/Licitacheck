"use client";

import type { ComponentType } from "react";
import { useState } from "react";
import { Apple, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";

export type SocialOAuthProvider = "google" | "microsoft" | "apple";

type SocialAuthButtonsProps = {
  mode: "login" | "register";
  enabledProviders: SocialOAuthProvider[];
};

const providers: Array<{
  id: SocialOAuthProvider;
  loginLabel: string;
  registerLabel: string;
  icon: ComponentType<{ className?: string }>;
}> = [
  {
    id: "google",
    loginLabel: "Continuar com Google",
    registerLabel: "Cadastrar com Google",
    icon: GoogleIcon
  },
  {
    id: "microsoft",
    loginLabel: "Continuar com Microsoft",
    registerLabel: "Cadastrar com Microsoft",
    icon: MicrosoftIcon
  },
  {
    id: "apple",
    loginLabel: "Continuar com Apple",
    registerLabel: "Cadastrar com Apple",
    icon: Apple
  }
];

export function SocialAuthButtons({ mode, enabledProviders }: SocialAuthButtonsProps) {
  const [loadingProvider, setLoadingProvider] = useState<SocialOAuthProvider | null>(null);
  const visibleProviders = providers.filter((provider) =>
    enabledProviders.includes(provider.id)
  );

  function startOAuth(provider: SocialOAuthProvider) {
    if (loadingProvider) {
      return;
    }

    setLoadingProvider(provider);
    window.location.assign(`/api/auth/oauth/${provider}?intent=${mode}`);
  }

  if (visibleProviders.length === 0) {
    return null;
  }

  return (
    <div className="grid gap-3">
      {visibleProviders.map((provider) => {
        const Icon = provider.icon;
        const isLoading = loadingProvider === provider.id;
        const label = mode === "register" ? provider.registerLabel : provider.loginLabel;

        return (
          <Button
            key={provider.id}
            type="button"
            variant="outline"
            className="h-11 w-full justify-center rounded-lg border-neutral-200 bg-white text-card-foreground shadow-sm hover:border-neutral-200 hover:bg-neutral-100"
            disabled={loadingProvider !== null}
            onClick={() => startOAuth(provider.id)}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Icon className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{isLoading ? "Conectando..." : label}</span>
          </Button>
        );
      })}
    </div>
  );
}

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18A10.94 10.94 0 0 0 1 12c0 1.77.42 3.45 1.18 4.94l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06L5.84 9.9C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

function MicrosoftIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path fill="#F25022" d="M3 3h8.5v8.5H3V3Z" />
      <path fill="#7FBA00" d="M12.5 3H21v8.5h-8.5V3Z" />
      <path fill="#00A4EF" d="M3 12.5h8.5V21H3v-8.5Z" />
      <path fill="#FFB900" d="M12.5 12.5H21V21h-8.5v-8.5Z" />
    </svg>
  );
}
