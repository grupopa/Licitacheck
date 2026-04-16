"use client";

import { useEffect, useRef, useState, useTransition } from "react";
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
import { formatCnpj } from "@/lib/cnpj";
import { newAnalysisSchema } from "@/lib/validators";

type FormValues = z.infer<typeof newAnalysisSchema>;

const steps = [
  {
    id: "caso",
    title: "Identificação do caso",
    description: "Defina o processo e o órgão licitante."
  },
  {
    id: "competidor",
    title: "Competidor",
    description: "Informe a empresa que será auditada."
  },
  {
    id: "observacoes",
    title: "Observações",
    description: "Registre o contexto inicial e confirme os dados."
  }
];

export function NewAnalysisWizard() {
  const router = useRouter();
  const [stepIndex, setStepIndex] = useState(0);
  const [isPending, startTransition] = useTransition();
  const [isAdvancingStep, setIsAdvancingStep] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [finalReviewConfirmed, setFinalReviewConfirmed] = useState(false);
  const stepAdvanceLock = useRef(false);
  const stepAdvanceTimer = useRef<number | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(newAnalysisSchema),
    defaultValues: {
      caseName: "",
      agency: "",
      editalNumber: "",
      sessionDate: "",
      competitorCnpj: "",
      notes: ""
    }
  });

  useEffect(() => {
    return () => {
      if (stepAdvanceTimer.current !== null) {
        window.clearTimeout(stepAdvanceTimer.current);
      }
    };
  }, []);

  const releaseStepAdvanceLock = () => {
    if (stepAdvanceTimer.current !== null) {
      window.clearTimeout(stepAdvanceTimer.current);
    }

    stepAdvanceTimer.current = window.setTimeout(() => {
      stepAdvanceLock.current = false;
      setIsAdvancingStep(false);
    }, 320);
  };

  const nextStep = async () => {
    if (stepAdvanceLock.current || isPending) {
      return;
    }

    setSubmissionError(null);
    stepAdvanceLock.current = true;
    setIsAdvancingStep(true);

    const currentStepIndex = stepIndex;
    const fields =
      currentStepIndex === 0
        ? ["caseName", "agency", "editalNumber", "sessionDate"]
        : ["competitorCnpj"];

    try {
      const isValid = await form.trigger(fields as Array<keyof FormValues>);

      if (isValid) {
        setStepIndex((current) => {
          if (current !== currentStepIndex) return current;
          return Math.min(current + 1, steps.length - 1);
        });
      }
    } finally {
      releaseStepAdvanceLock();
    }
  };

  const previousStep = () => {
    setSubmissionError(null);
    setStepIndex((current) => Math.max(current - 1, 0));
  };

  const submitAnalysis = form.handleSubmit((values) => {
    if (stepAdvanceLock.current || stepIndex < steps.length - 1) {
      return;
    }
    if (!finalReviewConfirmed) {
      setSubmissionError("Confirme a revisao final para concluir a criacao da analise.");
      return;
    }

    setSubmissionError(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/analyses", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(values)
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setSubmissionError(payload?.error ?? "Não foi possível criar a análise.");
          return;
        }

        const payload = (await response.json()) as { analysisId: string };
        router.push(`/analyses/${payload.analysisId}`);
        router.refresh();
      } catch {
        setSubmissionError("Falha de comunicação ao criar a análise.");
      }
    });
  });

  const cnpjValue = useWatch({
    control: form.control,
    name: "competitorCnpj"
  });
  const watchedValues = useWatch({
    control: form.control
  });

  return (
    <Card className="rounded-xl border border-[#E5E7EB] bg-white shadow-none">
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
              Fluxo guiado
            </p>
            <CardTitle className="mt-2 text-3xl">{steps[stepIndex].title}</CardTitle>
            <CardDescription className="mt-2">
              {steps[stepIndex].description}
            </CardDescription>
          </div>
          <div className="hidden rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-sm font-semibold text-[#0B0F1A] md:block">
            Etapa {stepIndex + 1} de {steps.length}
          </div>
        </div>
        <div className="mt-6 space-y-3">
          <Progress value={((stepIndex + 1) / steps.length) * 100} />
          <div className="grid gap-2 md:grid-cols-3">
            {steps.map((step, index) => (
              <div
                key={step.id}
                className={`rounded-lg border px-4 py-3 text-sm ${
                  index === stepIndex
                    ? "border-[#93C5FD] bg-[#EFF6FF]"
                    : index < stepIndex
                      ? "border-[#A7F3D0] bg-[#ECFDF3]"
                      : "border-[#E5E7EB] bg-white"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {index < stepIndex ? (
                    <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                  ) : (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0B0F1A] text-[10px] text-white">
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
        <form
          className="space-y-6"
          onSubmit={submitAnalysis}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (stepIndex < steps.length - 1) {
                void nextStep();
              }
            }
          }}
        >
          {stepIndex === 0 ? (
            <div className="grid gap-5 md:grid-cols-2">
              <Field
                label="Nome do caso"
                error={form.formState.errors.caseName?.message}
              >
                <Input
                  placeholder="Ex.: Revisão de habilitação do vencedor"
                  {...form.register("caseName")}
                />
              </Field>
              <Field label="Órgão" error={form.formState.errors.agency?.message}>
                <Input
                  placeholder="Ex.: Prefeitura de Belo Horizonte"
                  {...form.register("agency")}
                />
              </Field>
              <Field
                label="Número do edital"
                error={form.formState.errors.editalNumber?.message}
              >
                <Input placeholder="Ex.: PE 042/2026" {...form.register("editalNumber")} />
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
            <div className="grid gap-5 md:grid-cols-[1.3fr_0.7fr]">
              <Field
                label="CNPJ do competidor"
                error={form.formState.errors.competitorCnpj?.message}
              >
                <Input
                  placeholder="00.000.000/0000-00"
                  value={cnpjValue}
                  onChange={(event) => {
                    const digits = event.target.value.replace(/\D/g, "").slice(0, 14);
                    form.setValue("competitorCnpj", formatCnpj(digits), {
                      shouldDirty: true,
                      shouldValidate: false
                    });
                  }}
                />
              </Field>
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  O que acontece depois
                </p>
                <p className="mt-3 text-sm text-slate-700">
                  O sistema consulta dados cadastrais mockados, verifica sinais em PNCP,
                  CEIS/CNEP, TCU e SICAF e prepara o caso para upload documental.
                </p>
              </div>
            </div>
          ) : null}

          {stepIndex === 2 ? (
            <div className="grid gap-5 md:grid-cols-[1.2fr_0.8fr]">
              <Field label="Observações iniciais" error={form.formState.errors.notes?.message}>
                <Textarea
                  placeholder="Descreva o contexto, suspeitas iniciais ou pontos prioritários."
                  {...form.register("notes")}
                />
                <label className="mt-3 inline-flex items-start gap-3 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2 text-sm text-[#334155]">
                  <input
                    type="checkbox"
                    checked={finalReviewConfirmed}
                    onChange={(event) => {
                      setFinalReviewConfirmed(event.target.checked);
                      if (event.target.checked) {
                        setSubmissionError(null);
                      }
                    }}
                    className="mt-1 h-4 w-4 rounded border-[#CBD5E1]"
                  />
                  <span>
                    Confirmo que revisei os dados e desejo criar esta analise.
                  </span>
                </label>
              </Field>
              <div className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                  Resumo
                </p>
                <dl className="mt-4 space-y-3 text-sm">
                  <SummaryItem label="Caso" value={watchedValues.caseName || "Não informado"} />
                  <SummaryItem label="Órgão" value={watchedValues.agency || "Não informado"} />
                  <SummaryItem
                    label="Edital"
                    value={watchedValues.editalNumber || "Não informado"}
                  />
                  <SummaryItem
                    label="Sessão"
                    value={watchedValues.sessionDate || "Não informado"}
                  />
                  <SummaryItem label="CNPJ" value={watchedValues.competitorCnpj || "Não informado"} />
                </dl>
              </div>
            </div>
          ) : null}

          {submissionError ? (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
              {submissionError}
            </div>
          ) : null}

          <div className="flex flex-col justify-between gap-3 border-t border-[#E5E7EB] pt-6 md:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={previousStep}
              disabled={stepIndex === 0 || isPending || isAdvancingStep}
              className="gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </Button>
            {stepIndex < steps.length - 1 ? (
              <Button
                type="button"
                onClick={() => {
                  void nextStep();
                }}
                disabled={isPending || isAdvancingStep}
                className="gap-2"
              >
                Próxima etapa
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                type="submit"
                disabled={isPending || isAdvancingStep || !finalReviewConfirmed}
                className="gap-2"
              >
                {isPending ? "Criando análise..." : "Criar análise"}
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
