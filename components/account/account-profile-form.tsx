"use client";

import type { ReactNode } from "react";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { clampCnpjListInput, splitCnpjListTokens } from "@/lib/cnpj-list";
import { accountProfileSchema } from "@/lib/validators";

type FormValues = z.input<typeof accountProfileSchema>;

type AccountProfileFormProps = {
  defaultValues: FormValues;
  planName: string;
  planLinkedCnpjLimit: number;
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

type DigestDispatchResponse = {
  error?: string;
  retryAfterSeconds?: number;
  result?: {
    sent?: boolean;
    reason?: string;
    message?: string;
    itemCount?: number;
    recipient?: string;
  };
};

export function AccountProfileForm({
  defaultValues,
  planName,
  planLinkedCnpjLimit
}: AccountProfileFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [savedValues, setSavedValues] = useState<FormValues>({
    ...defaultValues,
    additionalBusinessCnpjs: defaultValues.additionalBusinessCnpjs ?? "",
    opportunityDigestEnabled: defaultValues.opportunityDigestEnabled ?? true
  });
  const [submissionState, setSubmissionState] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [digestDispatchState, setDigestDispatchState] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [isSendingDigestNow, setIsSendingDigestNow] = useState(false);
  const [isSendingDailyDigestNow, setIsSendingDailyDigestNow] = useState(false);
  const [digestRetryAfterSeconds, setDigestRetryAfterSeconds] = useState(0);

  const form = useForm<FormValues>({
    resolver: zodResolver(accountProfileSchema),
    defaultValues: savedValues
  });

  const digestEnabled = useWatch({
    control: form.control,
    name: "opportunityDigestEnabled"
  }) ?? false;
  const dailyDigestEnabled = useWatch({
    control: form.control,
    name: "dailyOpportunityDigestEnabled"
  }) ?? false;
  const primaryBusinessCnpj = useWatch({
    control: form.control,
    name: "businessCnpj"
  }) ?? "";
  const additionalBusinessCnpjs = useWatch({
    control: form.control,
    name: "additionalBusinessCnpjs"
  }) ?? "";
  const [cnpjLimitFeedback, setCnpjLimitFeedback] = useState<string | null>(null);
  const maxAdditionalCnpjs = Math.max(0, planLinkedCnpjLimit - 1);
  const additionalCnpjEntriesCount = splitCnpjListTokens(additionalBusinessCnpjs).length;
  const canEditAdditionalCnpjs = maxAdditionalCnpjs > 0 && primaryBusinessCnpj.trim().length > 0;
  const digestDispatchBlocked = digestRetryAfterSeconds > 0;

  useEffect(() => {
    if (digestRetryAfterSeconds <= 0) {
      return;
    }

    const timer = window.setInterval(() => {
      setDigestRetryAfterSeconds((current) => (current <= 1 ? 0 : current - 1));
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [digestRetryAfterSeconds]);

  const onSubmit = form.handleSubmit((values) => {
    setSubmissionState(null);
    setDigestDispatchState(null);
    setCnpjLimitFeedback(null);

    startTransition(async () => {
      try {
        const normalizedAdditionalBusinessCnpjs = values.businessCnpj?.trim()
          ? clampCnpjListInput(values.additionalBusinessCnpjs, maxAdditionalCnpjs)
          : "";
        const payloadValues: FormValues = {
          ...values,
          additionalBusinessCnpjs: normalizedAdditionalBusinessCnpjs
        };
        const response = await fetch("/api/account", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payloadValues)
        });

        const payload = (await response.json().catch(() => null)) as AccountPatchResponse | null;

        if (!response.ok) {
          setSubmissionState({
            tone: "error",
            message: payload?.error ?? "Não foi possível atualizar seus dados."
          });
          return;
        }

        const nextValues: FormValues = {
          ...savedValues,
          ...payloadValues,
          ...(payload?.user ?? {}),
          opportunityDigestEnabled:
            payload?.user?.opportunityDigestEnabled ??
            payloadValues.opportunityDigestEnabled ??
            true
        };

        setSavedValues(nextValues);
        form.reset(nextValues);

        if (payload?.requiresEmailVerification && payload.redirectTo) {
          // Validar que é um path relativo antes de navegar
          const safePath = payload.redirectTo.startsWith("/") ? payload.redirectTo : "/dashboard";
          window.location.href = safePath;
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
        message: "Falha de comunicação ao salvar a conta."
        });
      }
    });
  });

  async function sendDigestNow(mode: "daily" | "weekly" = "weekly") {
    setDigestDispatchState(null);
    if (mode === "daily") {
      setIsSendingDailyDigestNow(true);
    } else {
      setIsSendingDigestNow(true);
    }

    try {
      const response = await fetch(`/api/account/digest?mode=${mode}`, {
        method: "POST"
      });
      const payload = (await response.json().catch(() => null)) as DigestDispatchResponse | null;

      if (!response.ok) {
        if (response.status === 429) {
          const retryAfter =
            typeof payload?.retryAfterSeconds === "number" &&
            Number.isFinite(payload.retryAfterSeconds)
              ? Math.max(1, Math.trunc(payload.retryAfterSeconds))
              : 30;
          setDigestRetryAfterSeconds(retryAfter);
          setDigestDispatchState({
            tone: "error",
            message: `Aguarde ${retryAfter}s antes de tentar novo envio.`
          });
          return;
        }

        setDigestDispatchState({
          tone: "error",
          message: payload?.error ?? "Falha ao enviar digest agora."
        });
        return;
      }

      const result = payload?.result;
      if (!result?.sent) {
        if (result?.reason === "RADAR_PNCP_RATE_LIMITED") {
          setDigestDispatchState({
            tone: "error",
            message:
              result.message ??
              "O PNCP limitou a consulta neste momento. Aguarde alguns minutos e tente novamente."
          });
          return;
        }

        if (result?.reason === "profile-disabled") {
          setDigestDispatchState({
            tone: "error",
            message: "Ative o digest e salve o CNPJ principal para enviar agora."
          });
          return;
        }

        if (result?.reason === "recipient-missing") {
          setDigestDispatchState({
            tone: "error",
            message: "Informe um e-mail válido para receber o digest."
          });
          return;
        }

        setDigestDispatchState({
          tone: "error",
          message: result?.message ?? "O digest não foi enviado neste momento."
        });
        return;
      }

      const itemCount = typeof result.itemCount === "number" ? result.itemCount : null;
      if (itemCount === 0) {
        setDigestDispatchState({
          tone: "error",
          message:
            "Nenhum edital novo atingiu o corte mínimo de aderência. Nenhum e-mail foi enviado."
        });
      } else {
        setDigestDispatchState({
          tone: "success",
          message:
              itemCount != null
              ? `Digest enviado com ${itemCount} licitação(ões).`
              : "Digest enviado com sucesso."
        });
      }
      setDigestRetryAfterSeconds(0);

      router.refresh();
    } catch {
      setDigestDispatchState({
        tone: "error",
        message: "Falha de comunicação ao enviar digest agora."
      });
    } finally {
      if (mode === "daily") {
        setIsSendingDailyDigestNow(false);
      } else {
        setIsSendingDigestNow(false);
      }
    }
  }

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
            <Input placeholder="CNPJ ou CPF para cobrança" {...form.register("billingDocument")} />
          </Field>
          <Field
            label="Observações de faturamento"
            error={form.formState.errors.billingAddress?.message}
            className="md:col-span-2"
          >
            <Textarea
              placeholder="Endereço, centro de custo ou contato financeiro."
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
            Informe o CNPJ para sincronizar CNAE e gerar recomendações semanais por e-mail.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="CNPJ empresarial" error={form.formState.errors.businessCnpj?.message}>
            <Input placeholder="00.000.000/0000-00" {...form.register("businessCnpj")} />
          </Field>
          <Field
            label="CNPJs adicionais"
            error={form.formState.errors.additionalBusinessCnpjs?.message}
          >
            <Controller
              control={form.control}
              name="additionalBusinessCnpjs"
              render={({ field }) => (
                <Textarea
                  placeholder={
                    canEditAdditionalCnpjs
                      ? "Opcional. Um CNPJ por linha ou separado por vírgula."
                      : "Disponível quando houver CNPJ principal e limite no plano."
                  }
                  rows={3}
                  disabled={!canEditAdditionalCnpjs}
                  value={field.value ?? ""}
                  onChange={(event) => {
                    if (!canEditAdditionalCnpjs) {
                      field.onChange("");
                      return;
                    }

                    const nextValue = event.target.value;
                    const tokens = splitCnpjListTokens(nextValue);
                    if (tokens.length > maxAdditionalCnpjs) {
                      setCnpjLimitFeedback(
                        `Seu plano permite até ${maxAdditionalCnpjs} CNPJ adicional.`
                      );
                      field.onChange(tokens.slice(0, maxAdditionalCnpjs).join("\n"));
                      return;
                    }

                    setCnpjLimitFeedback(null);
                    field.onChange(nextValue);
                  }}
                />
              )}
            />
            <p className="text-xs text-muted-foreground">
              {maxAdditionalCnpjs > 0
                ? `${additionalCnpjEntriesCount}/${maxAdditionalCnpjs} CNPJs adicionais no plano.`
                : "Este plano permite apenas 1 CNPJ principal."}
            </p>
            {cnpjLimitFeedback ? (
              <p className="text-sm text-amber-600">{cnpjLimitFeedback}</p>
            ) : null}
          </Field>
          <Field
            label="E-mail para digest de oportunidades"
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
        <p className="text-sm leading-6 text-muted-foreground">
          Plano atual: {planName}. Este plano permite até {planLinkedCnpjLimit} CNPJ(s) por conta.
          Para mais de 2 CNPJs, solicite validação com o time comercial.
        </p>
        <div className="subtle-card px-4 py-3">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border border-border"
              {...form.register("opportunityDigestEnabled")}
            />
            <span className="text-sm leading-6 text-foreground">
              Ativar lembretes diários e agenda semanal de licitações alinhadas ao perfil do CNPJ.
            </span>
          </label>
        </div>
        <div className="subtle-card px-4 py-3">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border border-border"
              {...form.register("dailyOpportunityDigestEnabled")}
            />
            <div className="space-y-1">
              <span className="text-sm leading-6 text-foreground">
                Ativar envio diário dos 5 melhores editais do dia.
              </span>
              <p className="text-xs text-muted-foreground">
                Enviado todos os dias às 08h (horário de Brasília) com as oportunidades de maior aderência ao seu perfil.
              </p>
            </div>
          </label>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={isPending || isSendingDigestNow || isSendingDailyDigestNow || !digestEnabled || digestDispatchBlocked}
            onClick={() => { void sendDigestNow("weekly"); }}
          >
            {isSendingDigestNow
              ? "Enviando semanal..."
              : digestDispatchBlocked
                ? `Aguarde ${digestRetryAfterSeconds}s`
                : "Enviar digest semanal agora"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isPending || isSendingDigestNow || isSendingDailyDigestNow || !dailyDigestEnabled || digestDispatchBlocked}
            onClick={() => { void sendDigestNow("daily"); }}
          >
            {isSendingDailyDigestNow
              ? "Enviando diário..."
              : digestDispatchBlocked
                ? `Aguarde ${digestRetryAfterSeconds}s`
                : "Enviar digest diário agora"}
          </Button>
        </div>
        {digestDispatchState ? (
          <div
            className={
              digestDispatchState.tone === "success"
                ? "rounded-2xl border border-success/20 bg-success/10 px-4 py-3 text-sm text-success"
                : "rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            }
          >
            {digestDispatchState.message}
          </div>
        ) : null}
      </section>

      <section className="space-y-4">
        <div>
          <p className="panel-label">Personalização avançada</p>
          <h3 className="mt-2 text-xl font-semibold">Perfil comercial</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Esses dados refinam o radar de oportunidades e a análise de viabilidade. Quanto mais
            completo, mais precisa é a recomendação de participar ou não.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label="Áreas de atuação"
            error={form.formState.errors.commercialAreasOfExpertise?.message}
            className="md:col-span-2"
          >
            <Textarea
              placeholder={"Uma área por linha. Ex:\nFornecimento de equipamentos de TI\nServiços de manutenção predial"}
              rows={3}
              {...form.register("commercialAreasOfExpertise")}
            />
            <p className="text-xs text-muted-foreground">
              Usado para avaliar aderência ao objeto da licitação.
            </p>
          </Field>
          <Field
            label="Ticket médio (R$)"
            error={form.formState.errors.commercialAverageTicketValue?.message}
          >
            <Input
              placeholder="Ex: 50000"
              {...form.register("commercialAverageTicketValue")}
            />
            <p className="text-xs text-muted-foreground">
              Valor típico das licitações em que sua empresa participa.
            </p>
          </Field>
          <Field
            label="Margem mínima (%)"
            error={form.formState.errors.commercialMinimumMarginPercent?.message}
          >
            <Input
              placeholder="Ex: 15"
              {...form.register("commercialMinimumMarginPercent")}
            />
            <p className="text-xs text-muted-foreground">
              Licitações abaixo desta margem serão sinalizadas como inviáveis.
            </p>
          </Field>
          <Field
            label="Capacidade operacional"
            error={form.formState.errors.commercialOperationalCapacity?.message}
          >
            <Controller
              control={form.control}
              name="commercialOperationalCapacity"
              render={({ field }) => (
                <Select
                  value={field.value ?? "media"}
                  onValueChange={field.onChange}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="baixa">Baixa — projetos simples e pontuais</SelectItem>
                    <SelectItem value="media">Média — operações recorrentes</SelectItem>
                    <SelectItem value="alta">Alta — contratos de grande porte</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
            <p className="text-xs text-muted-foreground">
              Ajusta a análise de viabilidade para licitações complexas.
            </p>
          </Field>
          <Field
            label="Órgãos preferidos"
            error={form.formState.errors.commercialPreferredAgencies?.message}
          >
            <Textarea
              placeholder={"Um órgão por linha. Ex:\nPrefeitura de São Paulo\nMinistério da Saúde"}
              rows={3}
              {...form.register("commercialPreferredAgencies")}
            />
            <p className="text-xs text-muted-foreground">
              Oportunidades desses órgãos recebem prioridade no radar.
            </p>
          </Field>
          <Field
            label="Órgãos restritos"
            error={form.formState.errors.commercialRestrictedAgencies?.message}
          >
            <Textarea
              placeholder={"Um órgão por linha. Ex:\nSecretaria de Educação do Estado do AM"}
              rows={3}
              {...form.register("commercialRestrictedAgencies")}
            />
            <p className="text-xs text-muted-foreground">
              Oportunidades desses órgãos serão ocultadas ou rebaixadas.
            </p>
          </Field>
          <Field
            label="Palavras-chave a evitar"
            error={form.formState.errors.commercialAvoidedKeywords?.message}
            className="md:col-span-2"
          >
            <Textarea
              placeholder="Separadas por vírgula ou uma por linha. Ex: uniforme, limpeza, vigilância"
              rows={2}
              {...form.register("commercialAvoidedKeywords")}
            />
            <p className="text-xs text-muted-foreground">
              Editais com esses termos no objeto serão rebaixados ou ocultados no radar.
            </p>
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
