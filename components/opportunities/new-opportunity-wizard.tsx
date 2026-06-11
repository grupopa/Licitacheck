"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Loader2, Sparkles, UploadCloud } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export function NewOpportunityWizard() {
  const router = useRouter();
  const editalInputRef = useRef<HTMLInputElement | null>(null);
  const termInputRef = useRef<HTMLInputElement | null>(null);
  const [editalFiles, setEditalFiles] = useState<File[]>([]);
  const [termFiles, setTermFiles] = useState<File[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [formValues, setFormValues] = useState({
    caseName: "",
    agency: "",
    editalNumber: "",
    sessionDate: "",
    notes: ""
  });

  const totalFiles = editalFiles.length + termFiles.length;

  const updateField = (field: keyof typeof formValues, value: string) => {
    setFormValues((current) => ({
      ...current,
      [field]: value
    }));
  };

  const submit = () => {
    if (totalFiles === 0) {
      setMessage("Envie pelo menos o edital ou o termo de referencia para iniciar a leitura.");
      setIsError(true);
      return;
    }

    setMessage(null);
    setIsError(false);

    startTransition(async () => {
      try {
        const formData = new FormData();

        editalFiles.forEach((file) => formData.append("editalFiles", file));
        termFiles.forEach((file) => formData.append("termFiles", file));

        Object.entries(formValues).forEach(([key, value]) => {
          if (value.trim()) {
            formData.set(key, value.trim());
          }
        });

        const response = await fetch("/api/opportunities/intake", {
          method: "POST",
          body: formData
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setMessage(payload?.error ?? "Nao foi possivel iniciar a leitura automatica.");
          setIsError(true);
          return;
        }

        const payload = (await response.json()) as { analysisId: string };
        router.push(`/opportunities/${payload.analysisId}`);
        router.refresh();
      } catch {
        setMessage("Falha de comunicação ao iniciar a leitura automática.");
        setIsError(true);
      }
    });
  };

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden rounded-3xl border border-border bg-slate-900 shadow-[0_30px_100px_-65px_rgba(15,23,42,0.95)] dark:bg-slate-950">
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <p className="panel-label">Entrada estruturada</p>
              <CardTitle className="mt-3 text-3xl text-slate-50 md:text-[38px]">
                Envie o edital e inicie a leitura estruturada do processo
              </CardTitle>
              <p className="mt-3 text-sm leading-7 text-slate-400 md:text-[15px]">
                Envie o edital. A leitura organiza objeto, prazos, valores e pontos que
                merecem atenção para você decidir mais rápido.
              </p>
            </div>
            <div className="grid gap-3 rounded-2xl border border-border bg-slate-900/80 p-4 text-sm text-slate-300 lg:w-[340px] dark:bg-slate-900">
              <div className="flex items-start gap-3 rounded-xl border border-border bg-slate-950 px-4 py-3 dark:bg-slate-950">
                <Sparkles className="mt-0.5 h-4 w-4 text-primary" />
                <span>A análise já abre focada em decisão.</span>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-border bg-slate-950 px-4 py-3 dark:bg-slate-950">
                <FileText className="mt-0.5 h-4 w-4 text-primary" />
                <span>Campos manuais são opcionais. Use só se quiser ajustar algo.</span>
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 xl:grid-cols-2">
            <UploadIntakeZone
              title="Edital"
              description="Arquivo principal para ler objeto, regras do certame, prazos e exigencias."
              files={editalFiles}
              onSelect={setEditalFiles}
              inputRef={editalInputRef}
              recommended
            />
            <UploadIntakeZone
              title="Termo de referencia"
              description="Ajuda a detalhar item, quantidade, unidade, especificações técnicas e quantitativos."
              files={termFiles}
              onSelect={setTermFiles}
              inputRef={termInputRef}
            />
          </div>

          <div className="rounded-2xl border border-border bg-slate-900/80 p-5 dark:bg-slate-900">
            <button
              type="button"
              className="flex w-full items-center justify-between gap-4 text-left"
              onClick={() => setShowAdvanced((current) => !current)}
            >
              <div>
                <p className="panel-label">Revisao opcional</p>
                <h3 className="mt-2 text-lg font-semibold text-slate-50">Ajustar dados manualmente se quiser</h3>
                <p className="mt-1 text-sm leading-6 text-slate-400">
                  Se você não preencher nada, vamos usar o que aparecer no edital.
                </p>
              </div>
              <span className="rounded-full border border-border px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
                {showAdvanced ? "Ocultar" : "Mostrar"}
              </span>
            </button>

            {showAdvanced ? (
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <Field label="Nome do caso">
                  <Input
                    value={formValues.caseName}
                    placeholder="Ex.: participação em registro de preços para notebooks"
                    onChange={(event) => updateField("caseName", event.target.value)}
                  />
                </Field>
                <Field label="Órgão">
                  <Input
                    value={formValues.agency}
                    placeholder="Ex.: Tribunal de Justiça do Pará"
                    onChange={(event) => updateField("agency", event.target.value)}
                  />
                </Field>
                <Field label="Número do edital">
                  <Input
                    value={formValues.editalNumber}
                    placeholder="Ex.: PE 014/2026"
                    onChange={(event) => updateField("editalNumber", event.target.value)}
                  />
                </Field>
                <Field label="Data da sessão">
                  <Input
                    type="datetime-local"
                    value={formValues.sessionDate}
                    onChange={(event) => updateField("sessionDate", event.target.value)}
                  />
                </Field>
                <Field label="Observações" className="md:col-span-2">
                  <Textarea
                    value={formValues.notes}
                    placeholder="Ex.: revisar atestado técnico, prazo de entrega e exigências que podem pesar na decisão."
                    onChange={(event) => updateField("notes", event.target.value)}
                  />
                </Field>
              </div>
            ) : null}
          </div>

          {message ? (
            <div
              className={`rounded-lg border px-4 py-3 text-sm ${
                isError
                  ? "border-red-200 bg-red-50 text-red-700 dark:border-red-400/25 dark:bg-red-400/10 dark:text-red-300"
                  : "border-green-200 bg-green-50 text-green-700 dark:border-green-400/25 dark:bg-green-400/10 dark:text-green-300"
              }`}
            >
              {message}
            </div>
          ) : null}

          {isPending ? (
            <div className="rounded-2xl border border-blue-300 bg-blue-100 px-5 py-4 dark:border-blue-400/25 dark:bg-blue-400/10">
              <div className="flex items-center gap-3 text-sm font-semibold text-blue-900 dark:text-blue-100">
                <Loader2 className="h-4 w-4 animate-spin" />
                Analisando o edital...
              </div>
              <p className="mt-2 text-sm text-blue-800 dark:text-blue-100/80">
                Identificando pontos importantes para sua decisão.
              </p>
            </div>
          ) : null}

          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-slate-900/80 px-5 py-5 md:flex-row md:items-center md:justify-between dark:bg-slate-900">
            <div>
              <p className="panel-label">Resumo da entrada</p>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                {totalFiles > 0
                  ? `${totalFiles} arquivo(s) selecionado(s). Vamos abrir a análise pronta para revisão.`
                  : "Selecione o edital para começar."}
              </p>
            </div>
            <Button onClick={submit} disabled={isPending || totalFiles === 0} className="min-w-[240px]">
              {isPending ? "Analisando..." : "Analisar edital"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function UploadIntakeZone({
  title,
  description,
  files,
  onSelect,
  inputRef,
  recommended = false
}: {
  title: string;
  description: string;
  files: File[];
  onSelect: (files: File[]) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  recommended?: boolean;
}) {
  const [isDragging, setIsDragging] = useState(false);

  const assignFiles = (fileList: FileList | null) => {
    if (!fileList) {
      return;
    }

    onSelect(Array.from(fileList));
  };

  return (
    <div
      className={`rounded-3xl border-2 border-dashed px-5 py-7 transition-all duration-200 ${
        isDragging
          ? "border-blue-300 bg-blue-50 shadow-[0_22px_70px_-48px_rgba(37,99,235,0.95)] dark:border-blue-400 dark:bg-blue-400/10"
          : "border-border bg-slate-900 dark:bg-slate-900"
      }`}
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setIsDragging(false);
        assignFiles(event.dataTransfer.files);
      }}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-4">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-300 bg-blue-50 dark:border-blue-400/25 dark:bg-blue-400/10">
            <UploadCloud className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <p className="panel-label">Upload</p>
              {recommended ? (
                <span className="rounded-full border border-blue-300 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-900 dark:border-blue-400/25 dark:bg-blue-400/10 dark:text-blue-200">
                  Recomendado
                </span>
              ) : null}
            </div>
            <h3 className="mt-2 text-xl font-semibold text-slate-50">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-400">{description}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={() => inputRef.current?.click()}>
            Selecionar arquivos
          </Button>
        </div>
        <p className="text-xs text-slate-400">Ou arraste os arquivos para esta área.</p>

        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt"
          className="hidden"
          onChange={(event) => assignFiles(event.target.files)}
        />

        {files.length > 0 ? (
          <div className="rounded-2xl border border-border bg-slate-950 px-4 py-4 dark:bg-slate-950">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">
              Arquivos selecionados
            </p>
            <div className="mt-3 space-y-2 text-sm text-slate-300">
              {files.map((file) => (
                <div key={`${file.name}-${file.size}`} className="rounded-xl border border-border bg-slate-900 px-3 py-2 dark:bg-slate-900">
                  {file.name}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm leading-6 text-slate-400">
            Nenhum arquivo selecionado ainda.
          </p>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  className,
  children
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`space-y-2 ${className ?? ""}`}>
      <Label className="text-slate-300">{label}</Label>
      {children}
    </div>
  );
}
