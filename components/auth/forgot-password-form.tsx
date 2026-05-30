"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { forgotPasswordSchema } from "@/lib/validators";

type FormValues = z.infer<typeof forgotPasswordSchema>;

export function ForgotPasswordForm({
  defaultEmail = ""
}: {
  defaultEmail?: string;
}) {
  const [isPending, startTransition] = useTransition();
  const [submissionState, setSubmissionState] = useState<{
    error?: string;
    message?: string;
  }>({});

  const form = useForm<FormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: defaultEmail
    }
  });

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionState({});

    startTransition(async () => {
      try {
        const response = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(values)
        });

        const payload = (await response.json().catch(() => null)) as
          | { error?: string; message?: string }
          | null;

        if (!response.ok) {
          setSubmissionState({
            error: payload?.error ?? "Não foi possível solicitar a recuperação de senha."
          });
          return;
        }

        setSubmissionState({
          message:
            payload?.message ??
            "Se existir uma conta para este e-mail, enviaremos um link de recuperação."
        });
      } catch {
        setSubmissionState({
          error: "Falha de comunicação ao solicitar a recuperação."
        });
      }
    });
  });

  return (
    <div className="w-full rounded-lg border border-slate-200/80 bg-white/95 p-6 shadow-[0_24px_80px_-48px_rgba(15,23,42,0.55)] backdrop-blur sm:p-8">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          Recuperação
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Esqueci minha senha
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Se o e-mail estiver cadastrado, enviaremos as instruções.
        </p>
      </div>
      <div className="mt-6">
        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label className="text-sm font-medium text-foreground">E-mail</Label>
            <Input
              type="email"
              placeholder="voce@empresa.com.br"
              autoComplete="email"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("email")}
            />
            {form.formState.errors.email?.message ? (
              <p className="text-sm text-red-700">{form.formState.errors.email.message}</p>
            ) : null}
          </div>

          {submissionState.error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {submissionState.error}
            </div>
          ) : null}

          {submissionState.message ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              {submissionState.message}
            </div>
          ) : null}

          <Button type="submit" className="h-11 w-full rounded-lg" disabled={isPending}>
            {isPending ? "Enviando..." : "Enviar link de recuperação"}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            Lembrou a senha?{" "}
            <Link href="/login" className="font-semibold text-primary">
              Voltar para login
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
