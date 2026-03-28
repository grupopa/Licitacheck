"use client";

import Link from "next/link";
import type { Route } from "next";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginSchema } from "@/lib/validators";

type FormValues = z.infer<typeof loginSchema>;

export function LoginForm() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [submissionError, setSubmissionError] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: ""
    }
  });

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionError(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/auth/login", {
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
          setSubmissionError(payload?.error ?? "NÃ£o foi possÃ­vel entrar.");
          return;
        }

        router.push("/dashboard");
        router.refresh();
      } catch {
        setSubmissionError("Falha de comunicaÃ§Ã£o ao entrar.");
      }
    });
  });

  return (
    <Card className="surface-strong w-full max-w-[520px]">
      <CardHeader>
        <p className="panel-label">Acesso</p>
        <CardTitle className="mt-2 text-3xl">Entrar na plataforma</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={onSubmit}>
          <Field label="E-mail" error={form.formState.errors.email?.message}>
            <Input type="email" placeholder="voce@empresa.com.br" {...form.register("email")} />
          </Field>
          <Field label="Senha" error={form.formState.errors.password?.message}>
            <Input type="password" placeholder="Sua senha" {...form.register("password")} />
          </Field>

          {submissionError ? (
            <div className="rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {submissionError}
            </div>
          ) : null}

          <p className="text-sm text-muted-foreground">
            O acesso sÃ³ Ã© liberado apÃ³s a ativaÃ§Ã£o da conta pelo e-mail cadastrado.
          </p>

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? "Entrando..." : "Entrar"}
          </Button>

          <div className="space-y-2 text-sm text-muted-foreground">
            <p>
              Ainda nÃ£o tem conta?{" "}
              <Link href="/register" className="font-semibold text-primary">
                Criar conta
              </Link>
            </p>
            <p>
              Esqueceu sua senha?{" "}
              <Link href={"/forgot-password" as Route} className="font-semibold text-primary">
                Recuperar acesso
              </Link>
            </p>
            <p>
              Precisa de um novo link?{" "}
              <Link href="/verify-email/pending" className="font-semibold text-primary">
                Reenviar ativaÃ§Ã£o
              </Link>
            </p>
          </div>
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

