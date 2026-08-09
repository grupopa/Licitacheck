"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resendVerificationSchema } from "@/lib/validators";

type FormValues = z.infer<typeof resendVerificationSchema>;

export function ResendVerificationForm({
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
    resolver: zodResolver(resendVerificationSchema),
    defaultValues: {
      email: defaultEmail
    }
  });

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionState({});

    startTransition(async () => {
      try {
        const response = await fetch("/api/auth/resend-verification", {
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
            error: payload?.error ?? "Não foi possível reenviar o e-mail de ativação."
          });
          return;
        }

        setSubmissionState({
          message:
            payload?.message ??
            "Se existir uma conta pendente para este e-mail, um novo link foi enviado."
        });
      } catch {
        setSubmissionState({
          error: "Falha de comunicação ao reenviar o e-mail."
        });
      }
    });
  });

  return (
    <div className="w-full rounded-lg border border-border/80 bg-background/95 p-6 shadow-[0_24px_80px_-48px_rgba(15,23,42,0.55)] backdrop-blur sm:p-8">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          Ativação
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Reenviar link de ativação
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Informe seu e-mail para receber um novo link, se a conta ainda estiver pendente.
        </p>
      </div>
      <div className="mt-6">
        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label className="text-sm font-medium text-foreground">E-mail</Label>
            <Input
              type="email"
              placeholder="você@empresa.com.br"
              autoComplete="email"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("email")}
            />
            {form.formState.errors.email?.message ? (
              <p className="text-sm text-destructive">{form.formState.errors.email.message}</p>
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
            {isPending ? "Enviando..." : "Reenviar ativação"}
          </Button>
        </form>
      </div>
    </div>
  );
}
