"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, ArrowRight, CheckCircle2, FileText, FileUp, X } from "lucide-react";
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
    id: "documentos",
    title: "Documentos",
    description: "Envie o edital e os documentos de habilitação do concorrente."
  },
  {
    id: "observacoes",
    title: "Observações",
    description: "Registre o contexto inicial e confirme os dados."
  }
];

const allowedDocumentAccept = ".pdf,.docx,.txt";

export function NewAnalysisWizard() {
  const router = useRouter();
  const [stepIndex, setStepIndex] = useState(0);
  const [isPending, startTransition] = useTransition();
  const [isAdvancingStep, setIsAdvancingStep] = useState(false);
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const [createdAnalysisId, setCreatedAnalysisId] = useState<string | null>(null);
  const [finalReviewConfirmed, setFinalReviewConfirmed] = useState(false);
  const [editalFiles, setEditalFiles] = useState<File[]>([]);
  const [competitorFiles, setCompetitorFiles] = useState<File[]>([]);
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
        : currentStepIndex === 1
          ? ["competitorCnpj"]
          : [];

    try {
      const hasRequiredDocuments =
        currentStepIndex !== 2 || (editalFiles.length > 0 && competitorFiles.length > 0);
      const isValid = fields.length > 0
        ? await form.trigger(fields as Array<keyof FormValues>)
        : hasRequiredDocuments;

      if (isValid) {
        setStepIndex((current) => {
          if (current !== currentStepIndex) return current;
          return Math.min(current + 1, steps.length - 1);
        });
      } else if (currentStepIndex === 2) {
        setSubmissionError("Envie pelo menos um documento do edital e um documento de habilitação do concorrente.");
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
      setSubmissionError("Confirme a revisão final para concluir a criação da análise.");
      return;
    }
    if (editalFiles.length === 0 || competitorFiles.length === 0) {
      setSubmissionError("A análise de concorrente precisa do edital e dos documentos de habilitação do concorrente.");
      setStepIndex(2);
      return;
    }

    setSubmissionError(null);
    setCreatedAnalysisId(null);

    startTransition(async () => {
      let analysisId: string | null = null;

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
        analysisId = payload.analysisId;
        await uploadAnalysisFiles(analysisId, "EDITAL", editalFiles);
        await uploadAnalysisFiles(analysisId, "QUALIFICACAO", competitorFiles);
        await generateAiReport(analysisId);

        const appealResponse = await fetch(`/api/analyses/${analysisId}/generate-appeal`, {
          method: "POST"
        });

        if (!appealResponse.ok) {
          const errorPayload = (await appealResponse.json().catch(() => null)) as
            | { error?: string }
            | null;
          setCreatedAnalysisId(analysisId);
          setSubmissionError(
            `Caso criado e documentos enviados, mas o AI Lab ainda não concluiu a análise de recurso. ${
              errorPayload?.error ?? "Abra o caso para tentar novamente."
            }`
          );
          router.refresh();
          return;
        }

        setCreatedAnalysisId(null);
        router.push(`/analyses/${analysisId}/report`);
        router.refresh();
      } catch (error) {
        if (analysisId) {
          setCreatedAnalysisId(analysisId);
          setSubmissionError(
            `Caso criado, mas a análise automática ainda não concluiu. ${getSubmissionErrorMessage(error)}`
          );
          router.refresh();
          return;
        }

        setSubmissionError(getSubmissionErrorMessage(error));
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
    <Card className="rounded-3xl border border-border bg-[#0F172A] shadow-[0_30px_100px_-65px_rgba(15,23,42,0.95)]">
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#94A3B8]">
              Fluxo guiado
            </p>
            <CardTitle className="mt-2 text-3xl text-[#F8FAFC]">{steps[stepIndex].title}</CardTitle>
            <CardDescription className="mt-2 text-[#94A3B8]">
              {steps[stepIndex].description}
            </CardDescription>
          </div>
          <div className="hidden rounded-xl border border-border bg-[#111C31] px-4 py-3 text-sm font-semibold text-[#E2E8F0] md:block">
            Etapa {stepIndex + 1} de {steps.length}
          </div>
        </div>
        <div className="mt-6 space-y-3">
          <Progress value={((stepIndex + 1) / steps.length) * 100} />
          <div className="grid gap-2 md:grid-cols-4">
            {steps.map((step, index) => (
              <div
                key={step.id}
                className={`rounded-lg border px-4 py-3 text-sm ${
                  index === stepIndex
                    ? "border-blue-300 bg-blue-100 text-blue-900 dark:border-[#60A5FA] dark:bg-blue-400/10 dark:text-blue-100"
                    : index < stepIndex
                      ? "border-[#34D399] bg-emerald-400/10 text-emerald-100"
                      : "border-border bg-[#111C31] text-[#CBD5E1]"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {index < stepIndex ? (
                    <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                  ) : (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#2563EB] text-[10px] text-foreground">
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
                  placeholder="Ex.: revisão de habilitação do vencedor"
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
              <div className="rounded-2xl border border-border bg-[#111C31] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#94A3B8]">
                  O que acontece depois
                </p>
                <p className="mt-3 text-sm leading-6 text-[#CBD5E1]">
                  Vamos organizar o caso e destacar pontos que merecem conferência.
                </p>
              </div>
            </div>
          ) : null}

          {stepIndex === 2 ? (
            <div className="grid gap-5 lg:grid-cols-2">
              <FileUploadBox
                title="Edital de referência"
                description="PDF, DOCX ou TXT com edital, termo de referência e anexos oficiais."
                files={editalFiles}
                accept={allowedDocumentAccept}
                onAddFiles={(files) => setEditalFiles((current) => [...current, ...files])}
                onRemoveFile={(index) =>
                  setEditalFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))
                }
              />
              <FileUploadBox
                title="Documentos do concorrente"
                description="Habilitação, certidões, proposta, catálogo e demais evidências do competidor."
                files={competitorFiles}
                accept={allowedDocumentAccept}
                onAddFiles={(files) => setCompetitorFiles((current) => [...current, ...files])}
                onRemoveFile={(index) =>
                  setCompetitorFiles((current) => current.filter((_, itemIndex) => itemIndex !== index))
                }
              />
            </div>
          ) : null}

          {stepIndex === 3 ? (
            <div className="grid gap-5 md:grid-cols-[1.2fr_0.8fr]">
              <Field label="Observações iniciais" error={form.formState.errors.notes?.message}>
                <Textarea
                  placeholder="Descreva o contexto, suspeitas iniciais ou pontos prioritários."
                  {...form.register("notes")}
                />
                <label className="mt-3 inline-flex items-start gap-3 rounded-xl border border-border bg-[#111C31] px-3 py-2 text-sm text-[#CBD5E1]">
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
                    Confirmo que revisei os dados e desejo criar esta análise.
                  </span>
                </label>
              </Field>
              <div className="rounded-2xl border border-border bg-[#111C31] p-5">
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#94A3B8]">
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
                  <SummaryItem
                    label="Edital/anexos"
                    value={`${editalFiles.length} arquivo(s)`}
                  />
                  <SummaryItem
                    label="Docs concorrente"
                    value={`${competitorFiles.length} arquivo(s)`}
                  />
                </dl>
              </div>
            </div>
          ) : null}

          {submissionError ? (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C]">
              {submissionError}
              {createdAnalysisId ? (
                <Button asChild variant="outline" className="mt-3 border-[#FECACA] bg-white">
                  <a href={`/analyses/${createdAnalysisId}`}>Abrir caso criado</a>
                </Button>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col justify-between gap-3 border-t border-border pt-6 md:flex-row">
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
                {isPending ? "Enviando ao AI Lab..." : "Criar e analisar recurso"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

async function uploadAnalysisFiles(
  analysisId: string,
  bucket: "EDITAL" | "QUALIFICACAO",
  files: File[]
) {
  const formData = new FormData();
  formData.set("bucket", bucket);
  files.forEach((file) => formData.append("files", file));

  const response = await fetch(`/api/analyses/${analysisId}/upload`, {
    method: "POST",
    body: formData
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    const message = payload?.error ?? "Falha no upload dos documentos.";
    throw new Error(`${getBucketLabel(bucket)}: ${message}`);
  }
}

async function generateAiReport(analysisId: string) {
  const response = await fetch(`/api/analyses/${analysisId}/generate-ai-report`, {
    method: "POST"
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: string } | null;
    const message = payload?.error ?? "Falha ao gerar a análise IA do edital.";
    throw new Error(`Análise do edital: ${message}`);
  }
}

function getBucketLabel(bucket: "EDITAL" | "QUALIFICACAO") {
  return bucket === "EDITAL" ? "Edital/anexos" : "Documentos do concorrente";
}

function getSubmissionErrorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return "Falha de comunicação ao criar a análise ou enviar os documentos.";
}

function FileUploadBox({
  title,
  description,
  files,
  accept,
  onAddFiles,
  onRemoveFile
}: {
  title: string;
  description: string;
  files: File[];
  accept: string;
  onAddFiles: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const addFiles = (fileList: FileList | null) => {
    const nextFiles = Array.from(fileList ?? []);
    if (nextFiles.length > 0) {
      onAddFiles(nextFiles);
    }
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  return (
    <div
      className={`rounded-2xl border-2 border-dashed p-5 transition ${
        isDragging ? "border-blue-300 bg-blue-100 dark:border-[#60A5FA] dark:bg-blue-400/10" : "border-border bg-[#111C31]"
      }`}
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        addFiles(event.dataTransfer.files);
      }}
    >
      <div className="flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#2563EB]/30 bg-[#2563EB]/10">
          <FileUp className="h-5 w-5 text-blue-400 dark:text-blue-300" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#94A3B8]">
            Upload obrigatório
          </p>
          <h3 className="mt-2 text-lg font-semibold text-[#F8FAFC]">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-[#94A3B8]">{description}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" onClick={() => inputRef.current?.click()} className="gap-2">
              <FileText className="h-4 w-4" />
              Selecionar arquivos
            </Button>
            <p className="self-center text-xs text-[#94A3B8]">ou arraste para esta área</p>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={accept}
            className="hidden"
            onChange={(event) => addFiles(event.target.files)}
          />
          {files.length ? (
            <div className="mt-4 space-y-2">
              {files.map((file, index) => (
                <div
                  key={`${file.name}-${file.size}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-[#0F172A] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#E2E8F0]">{file.name}</p>
                    <p className="text-xs text-[#94A3B8]">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveFile(index)}
                    className="rounded-lg border border-border p-2 text-[#94A3B8] transition hover:text-foreground"
                    aria-label={`Remover ${file.name}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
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
      <Label className="text-[#CBD5E1]">{label}</Label>
      {children}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">
        {label}
      </dt>
      <dd className="font-medium text-[#E2E8F0]">{value}</dd>
    </div>
  );
}
