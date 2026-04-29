"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_POLICY_HINT } from "@/lib/security/password-policy";
import { registerSchema } from "@/lib/validators";

type FormValues = z.input<typeof registerSchema>;

export function RegisterForm() {
  const router = useRouter();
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
      acceptTerms: false,
      acceptPrivacyPolicy: false,
      marketingEmailConsent: false,
      radarPersonalizationConsent: false
    }
  });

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
          setSubmissionError(payload?.error ?? "Não foi possível criar a conta.");
          return;
        }

        const redirectTo = payload?.redirectTo;

        if (redirectTo) {
          window.location.assign(redirectTo);
          return;
        }

        router.push("/verify-email/pending");
        router.refresh();
      } catch {
        setSubmissionError("Falha de comunicação ao criar a conta.");
      }
    });
  });

  return (
    <Card className="surface-strong w-full max-w-[520px]">
      <CardHeader>
        <p className="panel-label">Cadastro</p>
        <CardTitle className="mt-2 text-3xl">Criar conta</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={onSubmit}>
          <Field label="Nome do responsável" error={form.formState.errors.name?.message}>
            <Input placeholder="Seu nome" {...form.register("name")} />
          </Field>
          <Field label="Nome da empresa" error={form.formState.errors.companyName?.message}>
            <Input placeholder="Empresa LTDA" {...form.register("companyName")} />
          </Field>
          <Field label="CNPJ" error={form.formState.errors.businessCnpj?.message}>
            <Input placeholder="00.000.000/0000-00" {...form.register("businessCnpj")} />
            <p className="text-xs text-muted-foreground">
              No teste grátis, cada conta começa com 1 CNPJ. Depois você pode ampliar no plano
              Empresa.
            </p>
          </Field>
          <Field label="E-mail" error={form.formState.errors.email?.message}>
            <Input type="email" placeholder="voce@empresa.com.br" {...form.register("email")} />
          </Field>
          <Field label="Senha" error={form.formState.errors.password?.message}>
            <Input type="password" placeholder="Crie uma senha forte" {...form.register("password")} />
            <p className="text-sm text-muted-foreground">{PASSWORD_POLICY_HINT}</p>
          </Field>

          <div className="space-y-3 rounded-2xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
            <label className="flex items-start gap-3 text-sm text-[#0B0F1A]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border border-[#CBD5E1]"
                {...form.register("acceptTerms")}
              />
              <span>
                Li e aceito os{" "}
                <a href="/termos" target="_blank" rel="noreferrer" className="font-semibold text-primary">
                  Termos de Uso
                </a>
                .
              </span>
            </label>
            {form.formState.errors.acceptTerms?.message ? (
              <p className="text-sm text-destructive">{form.formState.errors.acceptTerms.message}</p>
            ) : null}

            <label className="flex items-start gap-3 text-sm text-[#0B0F1A]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border border-[#CBD5E1]"
                {...form.register("acceptPrivacyPolicy")}
              />
              <span>
                Li e aceito a{" "}
                <a
                  href="/privacidade"
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold text-primary"
                >
                  Política de Privacidade
                </a>
                .
              </span>
            </label>
            {form.formState.errors.acceptPrivacyPolicy?.message ? (
              <p className="text-sm text-destructive">
                {form.formState.errors.acceptPrivacyPolicy.message}
              </p>
            ) : null}

            <label className="flex items-start gap-3 text-sm text-[#475467]">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 rounded border border-[#CBD5E1]"
                {...form.register("radarPersonalizationConsent")}
              />
              <span>
                Permito personalização do Radar com base em dados empresariais (opcional).
              </span>
            </label>
          </div>

          {submissionError ? (
            <div className="rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {submissionError}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? "Criando conta..." : "Criar conta"}
          </Button>
          <p className="text-xs text-muted-foreground">
            Teste grátis por 7 dias. Ao final, escolha Essencial, Profissional ou Empresa.
          </p>

          <p className="text-sm text-muted-foreground">
            Já possui acesso?{" "}
            <Link href="/login" className="font-semibold text-primary">
              Entrar
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}

function Field({
  label,
  error,
  children
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {children}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
