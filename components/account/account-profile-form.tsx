"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { accountProfileSchema } from "@/lib/validators";

type FormValues = z.infer<typeof accountProfileSchema>;

type AccountProfileFormProps = {
  defaultValues: FormValues;
};

export function AccountProfileForm({ defaultValues }: AccountProfileFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [savedValues, setSavedValues] = useState(defaultValues);
  const [submissionState, setSubmissionState] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(accountProfileSchema),
    defaultValues: savedValues
  });

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionState(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/account", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(values)
        });

        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
              user?: FormValues;
              redirectTo?: string;
              requiresEmailVerification?: boolean;
            }
          | null;

        if (!response.ok) {
          setSubmissionState({
            tone: "error",
            message: payload?.error ?? "Não foi possível atualizar seus dados."
          });
          return;
        }

        const nextValues = {
          ...values,
          ...payload?.user
        };

        setSavedValues(nextValues);
        form.reset(nextValues);

        if (payload?.requiresEmailVerification && payload.redirectTo) {
          window.location.href = payload.redirectTo;
          return;
        }

        setSubmissionState({
          tone: "success",
          message: "Dados da conta atualizados."
        });
        router.refresh();
      } catch {
        setSubmissionState({
          tone: "error",
          message: "Falha de comunicação ao salvar a conta."
        });
      }
    });
  });

  return (
    <form className="space-y-6" onSubmit={onSubmit}>
      <section className="space-y-4">
        <div>
          <p className="panel-label">Acesso</p>
          <h3 className="mt-2 text-xl font-semibold">Identificação do usuário</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Mantenha os dados do responsável atualizados para login, contato operacional e
            comunicação com sua equipe.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Nome" error={form.formState.errors.name?.message}>
            <Input placeholder="Responsável pela conta" {...form.register("name")} />
          </Field>
          <Field label="E-mail de acesso" error={form.formState.errors.email?.message}>
            <Input type="email" placeholder="voce@empresa.com.br" {...form.register("email")} />
          </Field>
          <Field label="Telefone" error={form.formState.errors.phone?.message}>
            <Input placeholder="(94) 99999-9999" {...form.register("phone")} />
          </Field>
          <Field label="Cargo" error={form.formState.errors.jobTitle?.message}>
            <Input placeholder="Gestor comercial" {...form.register("jobTitle")} />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <p className="panel-label">Contato</p>
          <h3 className="mt-2 text-xl font-semibold">Dados da empresa</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Estes campos ajudam a organizar titularidade da conta, contato principal e operação do
            cliente dentro do LicitaCheck.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Empresa" error={form.formState.errors.companyName?.message}>
            <Input placeholder="Grupo PA" {...form.register("companyName")} />
          </Field>
          <Field
            label="E-mail de faturamento"
            error={form.formState.errors.billingEmail?.message}
          >
            <Input
              type="email"
              placeholder="financeiro@empresa.com.br"
              {...form.register("billingEmail")}
            />
          </Field>
          <Field
            label="Documento de faturamento"
            error={form.formState.errors.billingDocument?.message}
          >
            <Input placeholder="CNPJ ou CPF para cobrança" {...form.register("billingDocument")} />
          </Field>
          <Field
            label="Observações de faturamento"
            error={form.formState.errors.billingAddress?.message}
            className="md:col-span-2"
          >
            <Textarea
              placeholder="Endereço, centro de custo, observações internas ou contato financeiro."
              {...form.register("billingAddress")}
            />
          </Field>
        </div>
      </section>

      {submissionState ? (
        <div
          className={
            submissionState.tone === "success"
              ? "rounded-2xl border border-success/20 bg-success/10 px-4 py-3 text-sm text-success"
              : "rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          }
        >
          {submissionState.message}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Salvando..." : "Salvar conta"}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={isPending}
          onClick={() => {
            form.reset(savedValues);
            setSubmissionState(null);
          }}
        >
          Restaurar
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  error,
  className,
  children
}: {
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <div className="space-y-2">
        <Label>{label}</Label>
        {children}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
    </div>
  );
}
