"use client";

import type { ReactNode } from "react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { accountProfileSchema } from "@/lib/validators";

type FormValues = z.input<typeof accountProfileSchema>;

type AccountProfileFormProps = {
  defaultValues: FormValues;
};

type AccountPatchResponse = {
  error?: string;
  user?: Partial<FormValues> & {
    opportunityDigestEnabled?: boolean;
  };
  redirectTo?: string;
  requiresEmailVerification?: boolean;
  businessWarning?: string | null;
};

export function AccountProfileForm({ defaultValues }: AccountProfileFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [savedValues, setSavedValues] = useState<FormValues>({
    ...defaultValues,
    opportunityDigestEnabled: defaultValues.opportunityDigestEnabled ?? false
  });
  const [submissionState, setSubmissionState] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(accountProfileSchema),
    defaultValues: savedValues
  });

  const digestEnabled = useWatch({
    control: form.control,
    name: "opportunityDigestEnabled"
  }) ?? false;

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

        const payload = (await response.json().catch(() => null)) as AccountPatchResponse | null;

        if (!response.ok) {
          setSubmissionState({
            tone: "error",
            message: payload?.error ?? "Nao foi possivel atualizar seus dados."
          });
          return;
        }

        const nextValues: FormValues = {
          ...savedValues,
          ...values,
          ...(payload?.user ?? {}),
          opportunityDigestEnabled:
            payload?.user?.opportunityDigestEnabled ?? values.opportunityDigestEnabled ?? false
        };

        setSavedValues(nextValues);
        form.reset(nextValues);

        if (payload?.requiresEmailVerification && payload.redirectTo) {
          window.location.href = payload.redirectTo;
          return;
        }

        const warningSuffix = payload?.businessWarning ? ` ${payload.businessWarning}` : "";
        setSubmissionState({
          tone: "success",
          message: `Dados da conta atualizados.${warningSuffix}`
        });
        router.refresh();
      } catch {
        setSubmissionState({
          tone: "error",
          message: "Falha de comunicacao ao salvar a conta."
        });
      }
    });
  });

  return (
    <form className="space-y-6" onSubmit={onSubmit}>
      <section className="space-y-4">
        <div>
          <p className="panel-label">Acesso</p>
          <h3 className="mt-2 text-xl font-semibold">Identificacao do usuario</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Mantenha os dados do responsavel atualizados para login, contato operacional e
            comunicacao com sua equipe.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Nome" error={form.formState.errors.name?.message}>
            <Input placeholder="Responsavel pela conta" {...form.register("name")} />
          </Field>
          <Field label="E-mail de acesso" error={form.formState.errors.email?.message}>
            <Input type="email" placeholder="voce@empresa.com.br" {...form.register("email")} />
          </Field>
          <Field label="Telefone" error={form.formState.errors.phone?.message}>
            <Input placeholder="(11) 99999-9999" {...form.register("phone")} />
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
            Estes campos ajudam a organizar titularidade da conta, contato principal e operacao do
            cliente dentro do LicitaCheck.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Empresa" error={form.formState.errors.companyName?.message}>
            <Input placeholder="Nome da empresa" {...form.register("companyName")} />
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
            <Input placeholder="CNPJ ou CPF para cobranca" {...form.register("billingDocument")} />
          </Field>
          <Field
            label="Observacoes de faturamento"
            error={form.formState.errors.billingAddress?.message}
            className="md:col-span-2"
          >
            <Textarea
              placeholder="Endereco, centro de custo ou contato financeiro."
              {...form.register("billingAddress")}
            />
          </Field>
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <p className="panel-label">Radar inteligente</p>
          <h3 className="mt-2 text-xl font-semibold">CNPJ e digest semanal</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Informe o CNPJ para sincronizar CNAE e gerar recomendacoes semanais por e-mail.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="CNPJ empresarial" error={form.formState.errors.businessCnpj?.message}>
            <Input placeholder="00.000.000/0000-00" {...form.register("businessCnpj")} />
          </Field>
          <Field
            label="E-mail para digest semanal"
            error={form.formState.errors.opportunityDigestEmail?.message}
          >
            <Input
              type="email"
              placeholder="comercial@empresa.com.br"
              disabled={!digestEnabled}
              {...form.register("opportunityDigestEmail")}
            />
          </Field>
        </div>
        <div className="rounded-2xl border border-border/70 bg-white/80 px-4 py-3">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border border-border"
              {...form.register("opportunityDigestEnabled")}
            />
            <span className="text-sm leading-6 text-slate-700">
              Ativar envio semanal de oportunidades alinhadas ao perfil do CNPJ.
            </span>
          </label>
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
  children: ReactNode;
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
