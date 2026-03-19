"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { newOpportunityAnalysisSchema } from "@/lib/validators";

type FormValues = z.infer<typeof newOpportunityAnalysisSchema>;

const steps = [
  {
    id: "caso",
    title: "Identificação da oportunidade",
    description: "Defina o órgão, o edital e a data da disputa."
  },
  {
    id: "escopo",
    title: "Escopo da leitura",
    description: "Registre o foco da análise e prepare a carga de edital e termo."
  },
  {
    id: "confirmacao",
    title: "Confirmação",
    description: "Confira os dados antes de abrir a oportunidade."
  }
];

export function NewOpportunityWizard() {
  const router = useRouter();
  const [stepIndex, setStepIndex] = useState(0);
  const [isPending, startTransition] = useTransition();
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const form = useForm<FormValues>({
    resolver: zodResolver(newOpportunityAnalysisSchema),
    defaultValues: {
      caseName: "",
      agency: "",
      editalNumber: "",
      sessionDate: "",
      notes: ""
    }
  });
  const values = useWatch({
    control: form.control
  });

  const nextStep = async () => {
    const fields =
      stepIndex === 0
        ? ["caseName", "agency", "editalNumber", "sessionDate"]
        : ["notes"];
    const isValid = await form.trigger(fields as Array<keyof FormValues>);

    if (isValid) {
      setStepIndex((current) => Math.min(current + 1, steps.length - 1));
    }
  };

  const previousStep = () => {
    setStepIndex((current) => Math.max(current - 1, 0));
  };

  const handleSubmit = form.handleSubmit((payload) => {
    setSubmissionError(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/opportunities", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        });

        if (!response.ok) {
          const errorPayload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setSubmissionError(
            errorPayload?.error ?? "Não foi possível criar a análise de oportunidade."
          );
          return;
        }

        const responsePayload = (await response.json()) as { analysisId: string };
        router.push(`/opportunities/${responsePayload.analysisId}`);
        router.refresh();
      } catch {
        setSubmissionError("Falha de comunicação ao abrir a oportunidade.");
      }
    });
  });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Fluxo guiado
            </p>
            <CardTitle className="mt-2 text-3xl">{steps[stepIndex].title}</CardTitle>
            <CardDescription className="mt-2">{steps[stepIndex].description}</CardDescription>
          </div>
          <div className="hidden rounded-3xl bg-secondary px-4 py-3 text-sm font-semibold text-slate-800 md:block">
            Etapa {stepIndex + 1} de {steps.length}
          </div>
        </div>
        <div className="mt-6 space-y-3">
          <Progress value={((stepIndex + 1) / steps.length) * 100} />
          <div className="grid gap-2 md:grid-cols-3">
            {steps.map((step, index) => (
              <div
                key={step.id}
                className={`rounded-2xl border px-4 py-3 text-sm ${
                  index === stepIndex
                    ? "border-primary bg-primary/5"
                    : index < stepIndex
                      ? "border-success bg-success/5"
                      : "border-border bg-white/70"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {index < stepIndex ? (
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  ) : (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] text-white">
                      {index + 1}
                    </span>
                  )}
                  {step.title}
                </div>
              </div>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <form className="space-y-6" onSubmit={handleSubmit}>
          {stepIndex === 0 ? (
            <div className="grid gap-5 md:grid-cols-2">
              <Field label="Nome da oportunidade" error={form.formState.errors.caseName?.message}>
                <Input
                  placeholder="Ex.: Participação no PE de notebooks corporativos"
                  {...form.register("caseName")}
                />
              </Field>
              <Field label="Órgão" error={form.formState.errors.agency?.message}>
                <Input
                  placeholder="Ex.: Tribunal de Justiça do Pará"
                  {...form.register("agency")}
                />
              </Field>
              <Field label="Número do edital" error={form.formState.errors.editalNumber?.message}>
                <Input placeholder="Ex.: PE 014/2026" {...form.register("editalNumber")} />
              </Field>
              <Field
                label="Data da disputa/sessão"
                error={form.formState.errors.sessionDate?.message}
              >
                <Input type="datetime-local" {...form.register("sessionDate")} />
              </Field>
            </div>
          ) : null}

          {stepIndex === 1 ? (
            <div className="grid gap-5 md:grid-cols-[1.15fr_0.85fr]">
              <Field label="Foco da análise" error={form.formState.errors.notes?.message}>
                <Textarea
                  placeholder="Ex.: comparar preços de mercado, avaliar pontos de esclarecimento, confirmar exigência de atestado e documentação crítica."
                  {...form.register("notes")}
                />
              </Field>
              <div className="rounded-3xl border border-border bg-secondary/60 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  O que acontece depois
                </p>
                <p className="mt-3 text-sm text-slate-700">
                  Após abrir a oportunidade, você envia edital e termo de referência para o sistema
                  extrair objeto, itens, habilitação, pontos de esclarecimento e sinais com
                  potencial de impugnação.
                </p>
              </div>
            </div>
          ) : null}

          {stepIndex === 2 ? (
            <div className="grid gap-5 md:grid-cols-[1.1fr_0.9fr]">
              <div className="rounded-3xl border border-border bg-white/80 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Próxima carga recomendada
                </p>
                <ul className="mt-4 space-y-3 text-sm leading-6 text-slate-700">
                  <li className="rounded-2xl bg-secondary/35 px-4 py-3">
                    Envie o edital completo em PDF.
                  </li>
                  <li className="rounded-2xl bg-secondary/35 px-4 py-3">
                    Envie o termo de referência para leitura do objeto e dos quantitativos.
                  </li>
                  <li className="rounded-2xl bg-secondary/35 px-4 py-3">
                    Depois revise a habilitação e use a matriz para organizar documentos.
                  </li>
                </ul>
              </div>
              <div className="rounded-3xl border border-border bg-white/80 p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Resumo
                </p>
                <dl className="mt-4 space-y-3 text-sm">
                  <SummaryItem label="Caso" value={values.caseName || "Não informado"} />
                  <SummaryItem label="Órgão" value={values.agency || "Não informado"} />
                  <SummaryItem label="Edital" value={values.editalNumber || "Não informado"} />
                  <SummaryItem label="Sessão" value={values.sessionDate || "Não informada"} />
                  <SummaryItem
                    label="Foco"
                    value={values.notes || "Leitura completa do edital e do termo."}
                  />
                </dl>
              </div>
            </div>
          ) : null}

          {submissionError ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {submissionError}
            </div>
          ) : null}

          <div className="flex flex-col justify-between gap-3 border-t border-border/70 pt-6 md:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={previousStep}
              disabled={stepIndex === 0 || isPending}
              className="gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </Button>
            {stepIndex < steps.length - 1 ? (
              <Button type="button" onClick={nextStep} className="gap-2">
                Próxima etapa
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button type="submit" disabled={isPending} className="gap-2">
                {isPending ? "Abrindo oportunidade..." : "Abrir oportunidade"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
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

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </dt>
      <dd className="font-medium text-slate-800">{value}</dd>
    </div>
  );
}
