"use client";

import Link from "next/link";
import type { Route } from "next";
import { useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { PasswordStrengthIndicator } from "@/components/auth/password-strength-indicator";
import {
  SocialAuthButtons,
  type SocialOAuthProvider
} from "@/components/auth/social-auth-buttons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { registerSchema } from "@/lib/validators";

type FormValues = z.input<typeof registerSchema>;

type RegisterFormProps = {
  enabledOAuthProviders?: SocialOAuthProvider[];
};

const oauthErrorMessages: Record<string, string> = {
  config: "Este método de cadastro ainda não foi configurado para o LicitaCheck.",
  start: "Não foi possível iniciar o cadastro com este provedor. Tente novamente.",
  callback: "Não foi possível concluir o cadastro com este provedor."
};

export function RegisterForm({ enabledOAuthProviders = [] }: RegisterFormProps = {}) {
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      companyName: "",
      businessCnpj: "",
      email: "",
      password: "",
      confirmPassword: "",
      acceptTerms: false,
      acceptPrivacyPolicy: false,
      marketingEmailConsent: false,
      radarPersonalizationConsent: false
    }
  });

  const watchedPassword = useWatch({ control: form.control, name: "password" });
  const watchedEmail = useWatch({ control: form.control, name: "email" });
  const watchedName = useWatch({ control: form.control, name: "name" });
  const oauthError = searchParams?.get("oauthError");
  const queryError = oauthError ? oauthErrorMessages[oauthError] ?? oauthErrorMessages.callback : null;
  const hasSocialAuth = enabledOAuthProviders.length > 0;

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionError(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/auth/register", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(values)
        });

        const payload = (await response.json().catch(() => null)) as
          | { error?: string; redirectTo?: string }
          | null;

        if (!response.ok) {
          setSubmissionError(payload?.error ?? "Não foi possível criar sua conta agora.");
          return;
        }

        window.location.assign(payload?.redirectTo || "/verify-email/pending");
      } catch {
        setSubmissionError("Não foi possível criar sua conta agora. Verifique sua conexão.");
      }
    });
  });

  return (
    <div className="w-full rounded-lg border border-slate-200/80 bg-white/95 p-6 shadow-[0_24px_80px_-48px_rgba(15,23,42,0.55)] backdrop-blur sm:p-8">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          LicitaCheck
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Criar sua conta no LicitaCheck
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Comece a organizar oportunidades, análises e documentos de licitação com mais controle.
        </p>
      </div>

      <div className="mt-6 space-y-5">
        {hasSocialAuth ? (
          <>
            <SocialAuthButtons mode="register" enabledProviders={enabledOAuthProviders} />

            <p className="text-center text-xs leading-5 text-muted-foreground">
              Ao continuar com uma conta social, você concorda com os{" "}
              <Link href={"/termos-de-uso" as Route} className="font-semibold text-primary">
                Termos de Uso
              </Link>{" "}
              e a{" "}
              <Link
                href={"/politica-de-privacidade" as Route}
                className="font-semibold text-primary"
              >
                Política de Privacidade
              </Link>
              .
            </p>

            <div className="relative">
              <div className="absolute inset-0 flex items-center" aria-hidden="true">
                <span className="w-full border-t border-slate-200" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-white px-3 text-xs font-medium text-muted-foreground">
                  ou cadastre-se com e-mail
                </span>
              </div>
            </div>
          </>
        ) : null}

        <form className="space-y-4" onSubmit={onSubmit}>
          {/* Honeypot anti-bot — hidden from humans, bots fill it */}
          <div className="absolute -left-[9999px] opacity-0" aria-hidden="true">
            <label htmlFor="register-website">Não preencha</label>
            <input
              id="register-website"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              {...form.register("website")}
            />
          </div>

          <Field label="Nome completo" error={form.formState.errors.name?.message} errorId="reg-name-error">
            <Input
              placeholder="Seu nome"
              autoComplete="name"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("name")}
            />
          </Field>

          <Field label="Empresa" error={form.formState.errors.companyName?.message} errorId="reg-company-error">
            <Input
              placeholder="Empresa LTDA"
              autoComplete="organization"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("companyName")}
            />
          </Field>

          <Field label="CNPJ da empresa (opcional)" error={form.formState.errors.businessCnpj?.message} errorId="reg-cnpj-error">
            <Input
              placeholder="00.000.000/0000-00"
              autoComplete="off"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("businessCnpj", {
                onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                  if (event.target.value.trim().length > 0) {
                    form.setValue("radarPersonalizationConsent", true, {
                      shouldDirty: true,
                      shouldValidate: true
                    });
                  }
                }
              })}
            />
            <p className="text-xs leading-5 text-muted-foreground">
              Usamos o CNPJ para montar seu perfil inicial e acelerar as primeiras recomendações.
            </p>
          </Field>

          <Field label="E-mail profissional" error={form.formState.errors.email?.message} errorId="reg-email-error">
            <Input
              type="email"
              placeholder="voce@empresa.com.br"
              autoComplete="email"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("email")}
            />
          </Field>

          <Field label="Senha" error={form.formState.errors.password?.message} errorId="reg-password-error">
            <Input
              type="password"
              placeholder="Crie uma senha forte"
              autoComplete="new-password"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("password")}
            />
            <PasswordStrengthIndicator
              password={watchedPassword}
              email={watchedEmail}
              name={watchedName}
            />
          </Field>

          <Field
            label="Confirmar senha"
            error={form.formState.errors.confirmPassword?.message}
            errorId="reg-confirm-password-error"
          >
            <Input
              type="password"
              placeholder="Repita sua senha"
              autoComplete="new-password"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("confirmPassword")}
            />
          </Field>

          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <label className="flex items-start gap-3 text-sm leading-6 text-muted-foreground">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border border-slate-300"
                disabled={isPending}
                {...form.register("acceptTerms")}
              />
              <span>
                Li e aceito os{" "}
                <Link href="/termos-de-uso" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary">
                  Termos de Uso
                </Link>
                .
              </span>
            </label>
            {form.formState.errors.acceptTerms?.message ? (
              <p className="text-sm text-red-700">{form.formState.errors.acceptTerms.message}</p>
            ) : null}

            <label className="flex items-start gap-3 text-sm leading-6 text-muted-foreground">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border border-slate-300"
                disabled={isPending}
                {...form.register("acceptPrivacyPolicy")}
              />
              <span>
                Li e aceito a{" "}
                <Link
                  href="/politica-de-privacidade"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-primary"
                >
                  Política de Privacidade
                </Link>
                .
              </span>
            </label>
            {form.formState.errors.acceptPrivacyPolicy?.message ? (
              <p className="text-sm text-red-700">
                {form.formState.errors.acceptPrivacyPolicy.message}
              </p>
            ) : null}

            <label className="flex items-start gap-3 text-sm leading-6 text-muted-foreground">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border border-slate-300"
                disabled={isPending}
                {...form.register("radarPersonalizationConsent")}
              />
              <span>
                Autorizar personalização do Radar com dados públicos do CNPJ para recomendar
                oportunidades compatíveis.
              </span>
            </label>

            <label className="flex items-start gap-3 text-sm leading-6 text-muted-foreground">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border border-slate-300"
                disabled={isPending}
                {...form.register("marketingEmailConsent")}
              />
              <span>Receber novidades, conteúdos e convites comerciais por e-mail.</span>
            </label>
          </div>

          {queryError ? <AlertMessage message={queryError} /> : null}

          {submissionError ? <AlertMessage message={submissionError} /> : null}

          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-800">
            <div className="flex gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
              <p>Após o cadastro por e-mail, enviaremos um link de ativação para sua caixa de entrada.</p>
            </div>
          </div>

          <Button type="submit" className="h-11 w-full rounded-lg" disabled={isPending}>
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Criando conta...
              </>
            ) : (
              "Criar conta com e-mail"
            )}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            Já possui acesso?{" "}
            <Link href="/login" className="font-semibold text-primary">
              Entrar
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}

function AlertMessage({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <div className="flex gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
        <p>{message}</p>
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
