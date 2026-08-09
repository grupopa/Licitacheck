"use client";

import { useState, useTransition } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_POLICY_HINT } from "@/lib/security/password-policy";
import { accountChangePasswordSchema } from "@/lib/validators";

type FormValues = z.input<typeof accountChangePasswordSchema>;

type PasswordChangePayload = {
  error?: string;
  requiresRelogin?: boolean;
  redirectTo?: string;
};

export function AccountSecurityPassword() {
  const [isPending, startTransition] = useTransition();
  const [submissionState, setSubmissionState] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(accountChangePasswordSchema),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmNewPassword: ""
    }
  });

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionState(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/account/password", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(values)
        });
        const payload = (await response.json().catch(() => null)) as PasswordChangePayload | null;

        if (!response.ok) {
          setSubmissionState({
            tone: "error",
            message: payload?.error ?? "Nao foi possivel alterar sua senha."
          });
          return;
        }

        if (payload?.requiresRelogin) {
          window.location.href = payload.redirectTo ?? "/login";
          return;
        }

        form.reset({
          currentPassword: "",
          newPassword: "",
          confirmNewPassword: ""
        });
        setSubmissionState({
          tone: "success",
          message: "Senha atualizada com sucesso. Outras sessões foram encerradas."
        });
      } catch {
        setSubmissionState({
          tone: "error",
          message: "Falha de comunicação ao alterar senha."
        });
      }
    });
  });

  return (
    <div className="rounded-xl border border-border bg-background">
      <div className="border-b border-border px-6 py-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">SEGURANCA</p>
        <h3 className="mt-2 text-lg font-semibold text-foreground">Alterar senha da conta</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Atualize a senha periodicamente e mantenha o acesso protegido.
        </p>
      </div>

      <form className="space-y-4 p-6" onSubmit={onSubmit}>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="account-current-password">Senha atual</Label>
            <Input
              id="account-current-password"
              type="password"
              autoComplete="current-password"
              placeholder="Digite sua senha atual"
              {...form.register("currentPassword")}
            />
            {form.formState.errors.currentPassword?.message ? (
              <p className="text-sm text-destructive">
                {form.formState.errors.currentPassword.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="account-new-password">Nova senha</Label>
            <Input
              id="account-new-password"
              type="password"
              autoComplete="new-password"
              placeholder="Digite a nova senha"
              {...form.register("newPassword")}
            />
            {form.formState.errors.newPassword?.message ? (
              <p className="text-sm text-destructive">{form.formState.errors.newPassword.message}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{PASSWORD_POLICY_HINT}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="account-confirm-password">Confirmar nova senha</Label>
            <Input
              id="account-confirm-password"
              type="password"
              autoComplete="new-password"
              placeholder="Repita a nova senha"
              {...form.register("confirmNewPassword")}
            />
            {form.formState.errors.confirmNewPassword?.message ? (
              <p className="text-sm text-destructive">
                {form.formState.errors.confirmNewPassword.message}
              </p>
            ) : null}
          </div>
        </div>

        {submissionState ? (
          <div
            className={
              submissionState.tone === "success"
                ? "rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success"
                : "rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            }
          >
            {submissionState.message}
          </div>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isPending}>
            {isPending ? "Alterando..." : "Alterar senha"}
          </Button>
        </div>
      </form>
    </div>
  );
}
