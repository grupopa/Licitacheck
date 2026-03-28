"use client";

import Link from "next/link";
import type { Route } from "next";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_POLICY_HINT } from "@/lib/security/password-policy";

const resetPasswordFormSchema = z
  .object({
    password: z.string().min(12, PASSWORD_POLICY_HINT).max(120, "Use ate 120 caracteres na senha."),
    confirmPassword: z.string().min(1, "Confirme a nova senha.")
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "As senhas nao conferem."
  });

type FormValues = z.infer<typeof resetPasswordFormSchema>;

export function ResetPasswordForm({
  token
}: {
  token: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [submissionState, setSubmissionState] = useState<{
    error?: string;
    message?: string;
  }>({});

  const form = useForm<FormValues>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: {
      password: "",
      confirmPassword: ""
    }
  });

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionState({});

    startTransition(async () => {
      try {
        const response = await fetch("/api/auth/reset-password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            token,
            password: values.password
          })
        });

        const payload = (await response.json().catch(() => null)) as
          | { error?: string; message?: string; redirectTo?: string }
          | null;

        if (!response.ok) {
          setSubmissionState({
            error: payload?.error ?? "Nao foi possivel redefinir a senha."
          });
          return;
        }

        setSubmissionState({
          message: "Senha redefinida com sucesso. Voce sera redirecionado para o login."
        });

        setTimeout(() => {
          router.push((payload?.redirectTo ?? "/login") as Route);
          router.refresh();
        }, 1200);
      } catch {
        setSubmissionState({
          error: "Falha de comunicacao ao redefinir a senha."
        });
      }
    });
  });

  return (
    <Card className="surface-strong w-full max-w-[520px]">
      <CardHeader>
        <p className="panel-label">Nova senha</p>
        <CardTitle className="mt-2 text-3xl">Redefinir senha</CardTitle>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label>Nova senha</Label>
            <Input type="password" placeholder="Digite sua nova senha" {...form.register("password")} />
            {form.formState.errors.password?.message ? (
              <p className="text-sm text-destructive">{form.formState.errors.password.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label>Confirmar nova senha</Label>
            <Input
              type="password"
              placeholder="Repita a nova senha"
              {...form.register("confirmPassword")}
            />
            {form.formState.errors.confirmPassword?.message ? (
              <p className="text-sm text-destructive">{form.formState.errors.confirmPassword.message}</p>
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
            {isPending ? "Salvando..." : "Salvar nova senha"}
          </Button>

          <p className="text-sm text-muted-foreground">
            Quer solicitar outro link?{" "}
            <Link href={"/forgot-password" as Route} className="font-semibold text-primary">
              Esqueci minha senha
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
