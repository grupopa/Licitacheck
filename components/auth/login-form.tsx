"use client";

import Link from "next/link";
import type { Route } from "next";
import { useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import {
  SocialAuthButtons,
  type SocialOAuthProvider
} from "@/components/auth/social-auth-buttons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginSchema } from "@/lib/validators";

type FormValues = z.infer<typeof loginSchema>;

type LoginFormProps = {
  submitLabel?: string;
  loadingLabel?: string;
  endpoint?: string;
  fallbackRedirectTo?: Route;
  showRegisterLinks?: boolean;
  showSocialAuth?: boolean;
  enabledOAuthProviders?: SocialOAuthProvider[];
};

const oauthErrorMessages: Record<string, string> = {
  config: "Este método de entrada ainda não foi configurado para o LicitaCheck.",
  start: "Não foi possível iniciar o login com este provedor. Tente novamente.",
  callback: "Não foi possível concluir o login com este provedor."
};

export function LoginForm({
  submitLabel = "Entrar",
  loadingLabel = "Entrando...",
  endpoint = "/api/auth/login",
  fallbackRedirectTo = "/inicio",
  showRegisterLinks = true,
  showSocialAuth = true,
  enabledOAuthProviders = []
}: LoginFormProps = {}) {
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [submissionError, setSubmissionError] = useState<{
    message: string;
    code?: string;
  } | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: ""
    }
  });

  const oauthError = searchParams?.get("oauthError");
  const registered = searchParams?.get("registered") === "1";
  const queryError = oauthError ? oauthErrorMessages[oauthError] ?? oauthErrorMessages.callback : null;
  const watchedEmail = useWatch({
    control: form.control,
    name: "email"
  });

  function navigateToRedirect(redirectTo: string | undefined | null) {
    const trimmedRedirect = redirectTo?.trim();

    if (!trimmedRedirect) {
      window.location.assign(fallbackRedirectTo);
      return;
    }

    try {
      const parsed = new URL(trimmedRedirect, window.location.origin);

      if (
        (parsed.protocol === "http:" || parsed.protocol === "https:") &&
        parsed.origin === window.location.origin
      ) {
        window.location.assign(`${parsed.pathname}${parsed.search}${parsed.hash}`);
        return;
      }
    } catch {
      window.location.assign(fallbackRedirectTo);
      return;
    }

    window.location.assign(fallbackRedirectTo);
  }

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionError(null);

    startTransition(async () => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(values)
        });

        const payload = (await response.json().catch(() => null)) as
          | { error?: string; code?: string; redirectTo?: string }
          | null;

        if (!response.ok) {
          setSubmissionError({
            message: payload?.error ?? "Não foi possível entrar agora. Tente novamente.",
            code: payload?.code
          });
          return;
        }

        navigateToRedirect(payload?.redirectTo);
      } catch {
        setSubmissionError({
          message: "Não foi possível entrar agora. Verifique sua conexão e tente novamente."
        });
      }
    });
  });

  const emailForActivation = encodeURIComponent(watchedEmail || "");
  const activationHref = emailForActivation
    ? (`/verify-email/pending?email=${emailForActivation}` as Route)
    : ("/verify-email/pending" as Route);
  const isEmailNotVerified = submissionError?.code === "EMAIL_NOT_VERIFIED";
  const visibleOAuthProviders = showSocialAuth ? enabledOAuthProviders : [];
  const hasSocialAuth = visibleOAuthProviders.length > 0;

  return (
    <div className="w-full rounded-lg border border-slate-200/80 bg-card/95 p-6 shadow-[0_24px_80px_-48px_rgba(15,23,42,0.55)] backdrop-blur sm:p-8">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          LicitaCheck
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Entrar no LicitaCheck
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Acesse sua central de oportunidades, análises e propostas em poucos segundos.
        </p>
      </div>

      <div className="mt-6 space-y-5">
        {hasSocialAuth ? (
          <>
            <SocialAuthButtons mode="login" enabledProviders={visibleOAuthProviders} />

            <div className="relative">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <span className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-card px-3 text-xs font-medium text-muted-foreground">
                  ou continue com e-mail
                </span>
              </div>
            </div>
          </>
        ) : null}

        <form className="space-y-4" onSubmit={onSubmit}>
          <Field label="E-mail" error={form.formState.errors.email?.message} errorId="login-email-error">
            <Input
              type="email"
              placeholder="você@empresa.com.br"
              autoComplete="email"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("email")}
            />
          </Field>

          <Field label="Senha" error={form.formState.errors.password?.message} errorId="login-password-error">
            <div className="relative">
              <Input
                type={showPassword ? "text" : "password"}
                placeholder="Sua senha"
                autoComplete="current-password"
                disabled={isPending}
                className="rounded-lg pr-11"
                {...form.register("password")}
              />
              <button
                type="button"
                className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition hover:bg-slate-100 hover:text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:pointer-events-none disabled:opacity-50"
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                aria-pressed={showPassword}
                title={showPassword ? "Ocultar senha" : "Mostrar senha"}
                disabled={isPending}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </Field>

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <Link href={"/forgot-password" as Route} className="font-semibold text-primary">
              Esqueci minha senha
            </Link>
            <Link href={activationHref} className="font-semibold text-primary">
              Reenviar ativação
            </Link>
          </div>

          {queryError ? <AlertMessage message={queryError} /> : null}

          {registered ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              Conta criada. Você já pode entrar com seu e-mail e senha.
            </div>
          ) : null}

          {submissionError ? (
            <AlertMessage
              message={
                isEmailNotVerified
                  ? "Sua conta ainda precisa ser ativada. Verifique seu e-mail ou solicite um novo link."
                  : submissionError.message
              }
            >
              {isEmailNotVerified ? (
                <Link href={activationHref} className="mt-2 inline-flex font-semibold text-primary">
                  Solicitar novo link de ativação
                </Link>
              ) : null}
            </AlertMessage>
          ) : null}

          <Button type="submit" className="h-11 w-full rounded-lg" disabled={isPending}>
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {loadingLabel}
              </>
            ) : (
              submitLabel
            )}
          </Button>

          {showRegisterLinks ? (
            <p className="text-center text-sm text-muted-foreground">
              Ainda não tem conta?{" "}
              <Link href="/register" className="font-semibold text-primary">
                Criar conta
              </Link>
            </p>
          ) : null}
        </form>
      </div>
    </div>
  );
}

function AlertMessage({
  message,
  children
}: {
  message: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <div className="flex gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
        <div>
          <p>{message}</p>
          {children}
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  error,
  errorId,
  children
}: {
  label: string;
  error?: string;
  errorId?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-sm font-medium text-foreground">{label}</Label>
      {errorId
        ? <div aria-describedby={errorId} aria-invalid={Boolean(error)}>{children}</div>
        : children}
      {error ? <p id={errorId} className="text-sm text-red-700" role="alert">{error}</p> : null}
    </div>
  );
}
