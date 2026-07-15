"use client";

import Link from "next/link";
import type { Route } from "next";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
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
    message: "As senhas não conferem."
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
          error: "Falha de comunicação ao redefinir a senha."
        });
      }
    });
  });

  return (
    <div className="w-full rounded-lg border border-border/80 bg-card/95 p-6 shadow-[0_24px_80px_-48px_rgba(15,23,42,0.55)] backdrop-blur sm:p-8">
      <div className="space-y-2 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
          Nova senha
        </p>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">Redefinir senha</h2>
        <p className="text-sm leading-6 text-muted-foreground">
          Após salvar, você poderá entrar com e-mail e senha.
        </p>
      </div>
      <div className="mt-6">
        <form className="space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label className="text-sm font-medium text-foreground">Nova senha</Label>
            <Input
              type="password"
              placeholder="Digite sua nova senha"
              autoComplete="new-password"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("password")}
            />
            {form.formState.errors.password?.message ? (
              <p className="text-sm text-destructive">{form.formState.errors.password.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium text-foreground">Confirmar nova senha</Label>
            <Input
              type="password"
              placeholder="Repita a nova senha"
              autoComplete="new-password"
              disabled={isPending}
              className="rounded-lg"
              {...form.register("confirmPassword")}
            />
            {form.formState.errors.confirmPassword?.message ? (
              <p className="text-sm text-destructive">{form.formState.errors.confirmPassword.message}</p>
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
            {isPending ? "Salvando..." : "Salvar nova senha"}
          </Button>

          <p className="text-center text-sm text-muted-foreground">
            Quer solicitar outro link?{" "}
            <Link href={"/forgot-password" as Route} className="font-semibold text-primary">
              Esqueci minha senha
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
}
