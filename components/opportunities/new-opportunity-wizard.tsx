"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Sparkles, UploadCloud } from "lucide-react";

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
        setMessage("Falha de comunicacao ao iniciar a leitura automatica.");
        setIsError(true);
      }
    });
  };

  return (
    <div className="space-y-6">
      <Card className="surface-strong overflow-hidden">
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-3xl">
              <p className="panel-label">Entrada rapida</p>
              <CardTitle className="mt-3 text-3xl md:text-[38px]">
                Jogue o edital e deixe o sistema montar a leitura
              </CardTitle>
              <p className="mt-3 text-sm leading-7 text-muted-foreground md:text-[15px]">
                Envie o edital e o termo de referencia. O sistema tenta identificar orgao,
                numero do edital, data da sessao, objeto, itens, exigencias de habilitacao,
                pontos de esclarecimento, impugnacao e historico de mercado automaticamente.
              </p>
            </div>
            <div className="grid gap-3 rounded-[28px] border border-border/80 bg-secondary/45 p-4 text-sm text-slate-700 lg:w-[340px]">
              <div className="flex items-start gap-3 rounded-[22px] bg-white/85 px-4 py-3">
                <Sparkles className="mt-0.5 h-4 w-4 text-primary" />
                <span>Preenchimento automatico do caso e leitura comercial logo na entrada.</span>
              </div>
              <div className="flex items-start gap-3 rounded-[22px] bg-white/85 px-4 py-3">
                <FileText className="mt-0.5 h-4 w-4 text-primary" />
                <span>Os campos manuais ficam opcionais, apenas para ajuste fino se precisar.</span>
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
              description="Ajuda a detalhar item, quantidade, unidade, especificacoes tecnicas e quantitativos."
              files={termFiles}
              onSelect={setTermFiles}
              inputRef={termInputRef}
            />
          </div>

          <div className="rounded-[28px] border border-border/80 bg-white/85 p-5">
            <button
              type="button"
              className="flex w-full items-center justify-between gap-4 text-left"
              onClick={() => setShowAdvanced((current) => !current)}
            >
              <div>
                <p className="panel-label">Revisao opcional</p>
                <h3 className="mt-2 text-lg font-semibold">Ajustar dados manualmente se quiser</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  Se voce nao preencher nada, vamos inferir orgao, edital, sessao e nome do caso a partir do documento.
                </p>
              </div>
              <span className="rounded-full border border-border/80 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                {showAdvanced ? "Ocultar" : "Mostrar"}
              </span>
            </button>

            {showAdvanced ? (
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <Field label="Nome do caso">
                  <Input
                    value={formValues.caseName}
                    placeholder="Ex.: Participacao em registro de precos para notebooks"
                    onChange={(event) => updateField("caseName", event.target.value)}
                  />
                </Field>
                <Field label="Orgao">
                  <Input
                    value={formValues.agency}
                    placeholder="Ex.: Tribunal de Justica do Para"
                    onChange={(event) => updateField("agency", event.target.value)}
                  />
                </Field>
                <Field label="Numero do edital">
                  <Input
                    value={formValues.editalNumber}
                    placeholder="Ex.: PE 014/2026"
                    onChange={(event) => updateField("editalNumber", event.target.value)}
                  />
                </Field>
                <Field label="Data da sessao">
                  <Input
                    type="datetime-local"
                    value={formValues.sessionDate}
                    onChange={(event) => updateField("sessionDate", event.target.value)}
                  />
                </Field>
                <Field label="Observacoes" className="md:col-span-2">
                  <Textarea
                    value={formValues.notes}
                    placeholder="Ex.: dar peso maior para atestado tecnico, esclarecer prazo de entrega e comparar historico do PNCP."
                    onChange={(event) => updateField("notes", event.target.value)}
                  />
                </Field>
              </div>
            ) : null}
          </div>

          {message ? (
            <div
              className={`rounded-2xl border px-4 py-3 text-sm ${
                isError
                  ? "border-destructive/20 bg-destructive/5 text-destructive"
                  : "border-success/20 bg-success/5 text-success"
              }`}
            >
              {message}
            </div>
          ) : null}

          <div className="flex flex-col gap-3 rounded-[28px] border border-border/80 bg-secondary/35 px-5 py-5 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="panel-label">Resumo da entrada</p>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                {totalFiles > 0
                  ? `${totalFiles} arquivo(s) selecionado(s). A leitura automatica vai criar o caso, subir os documentos e abrir a analise pronta para revisao.`
                  : "Selecione edital e/ou termo de referencia para iniciar a leitura automatica."}
              </p>
            </div>
            <Button onClick={submit} disabled={isPending || totalFiles === 0} className="min-w-[240px]">
              {isPending ? "Montando leitura..." : "Gerar leitura automatica"}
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
      className={`relative overflow-hidden rounded-[30px] border-2 border-dashed px-5 py-6 transition-all duration-200 ${
        isDragging
          ? "border-primary bg-primary/5 shadow-[0_20px_40px_-30px_hsl(var(--primary))]"
          : "border-border/80 bg-gradient-to-br from-white via-white to-secondary/35"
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
      <div className="absolute right-0 top-0 h-24 w-24 rounded-full bg-primary/5 blur-2xl" />
      <div className="relative space-y-4">
        <div className="flex items-start gap-4">
          <div className="inline-flex h-14 w-14 items-center justify-center rounded-[22px] border border-primary/10 bg-primary/10">
            <UploadCloud className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <p className="panel-label">Upload</p>
              {recommended ? (
                <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                  Recomendado
                </span>
              ) : null}
            </div>
            <h3 className="mt-2 text-xl font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={() => inputRef.current?.click()}>
            Selecionar arquivos
          </Button>
          <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
            Arraste ou clique
          </Button>
        </div>

        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.txt"
          className="hidden"
          onChange={(event) => assignFiles(event.target.files)}
        />

        {files.length > 0 ? (
          <div className="rounded-[24px] border border-border/80 bg-white/85 px-4 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Arquivos selecionados
            </p>
            <div className="mt-3 space-y-2 text-sm text-slate-700">
              {files.map((file) => (
                <div key={`${file.name}-${file.size}`} className="rounded-2xl bg-secondary/35 px-3 py-2">
                  {file.name}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm leading-6 text-muted-foreground">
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
      <Label>{label}</Label>
      {children}
    </div>
  );
}
