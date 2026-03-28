"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
            error: payload?.error ?? "Nao foi possivel solicitar a recuperacao de senha."
          });
          return;
        }

        setSubmissionState({
          message:
            payload?.message ??
            "Se existir uma conta para este e-mail, enviaremos um link de recuperacao."
        });
      } catch {
        setSubmissionState({
          error: "Falha de comunicacao ao solicitar a recuperacao."
        });
      }
    });
  });

  return (
    <Card className="surface-strong w-full max-w-[520px]">
      <CardHeader>
        <p className="panel-label">Recuperacao</p>
        <CardTitle className="mt-2 text-3xl">Esqueci minha senha</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label>E-mail</Label>
            <Input type="email" placeholder="voce@empresa.com.br" {...form.register("email")} />
            {form.formState.errors.email?.message ? (
              <p className="text-sm text-destructive">{form.formState.errors.email.message}</p>
            ) : null}
          </div>

          {submissionState.error ? (
            <div className="rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {submissionState.error}
            </div>
          ) : null}

          {submissionState.message ? (
            <div className="rounded-2xl border border-success/20 bg-success/5 px-4 py-3 text-sm text-emerald-700">
              {submissionState.message}
            </div>
          ) : null}

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? "Enviando..." : "Enviar link de recuperacao"}
          </Button>

          <p className="text-sm text-muted-foreground">
            Lembrou a senha?{" "}
            <Link href="/login" className="font-semibold text-primary">
              Voltar para login
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
