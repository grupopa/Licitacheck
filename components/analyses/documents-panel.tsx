"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp } from "lucide-react";

import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import { formatDateTime, formatFileSize } from "@/lib/format";
import type { AnalysisDetailView, UploadedDocumentView } from "@/types/view-models";

const uploadBuckets = [
  {
    key: "EDITAL",
    title: "Edital PDF",
    description: "Base documental principal para extração dos requisitos."
  },
  {
    key: "TERMO_REFERENCIA",
    title: "Termo de referência PDF",
    description: "Complementa critérios técnicos e quantitativos mínimos."
  },
  {
    key: "QUALIFICACAO",
    title: "Documentos de habilitação",
    description: "Certidões, contrato social, balanço, atestados e declarações."
  },
  {
    key: "PROPOSTA_CATALOGO",
    title: "Proposta / catálogo / evidências",
    description:
      "Arquivos opcionais de proposta comercial, catálogo técnico ou evidências manuais de consultas oficiais."
  }
] as const;

const categoryOptions = Object.entries(DOCUMENT_CATEGORY_LABELS) as Array<
  [keyof typeof DOCUMENT_CATEGORY_LABELS, string]
>;

export function DocumentsPanel({ analysis }: { analysis: AnalysisDetailView }) {
  return (
    <div className="space-y-6">
      <Card className="surface-strong border-warning/20 bg-warning/5">
        <CardContent className="p-5">
          <p className="panel-label text-warning-foreground">Evidências oficiais</p>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Use a área <strong>Proposta / catálogo / evidências</strong> para anexar
            PDF, print ou relatório exportado de diligências manuais como TCU, SICAF
            e outras consultas externas.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {uploadBuckets.map((bucket) => (
          <UploadZone
            key={bucket.key}
            analysisId={analysis.id}
            bucket={bucket.key}
            title={bucket.title}
            description={bucket.description}
          />
        ))}
      </div>

      <Card className="surface-strong">
        <CardHeader className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="panel-label">Carga documental</p>
            <CardTitle className="mt-2">Arquivos enviados</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {analysis.uploadedDocuments.length === 0 ? (
            <EmptyState
              icon={FileUp}
              title="Nenhum documento enviado"
              description="Envie edital, termo de referência, documentos de habilitação e, quando houver diligência manual, as evidências oficiais da consulta."
            />
          ) : (
            <div className="overflow-hidden rounded-[30px] border border-border/80 bg-white/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.8)]">
              <Table>
                <TableHeader className="bg-slate-50/90">
                  <TableRow className="hover:bg-slate-50/90">
                    <TableHead>Arquivo</TableHead>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Extração</TableHead>
                    <TableHead>Confiança</TableHead>
                    <TableHead>Upload</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {analysis.uploadedDocuments.map((document) => (
                    <DocumentRow
                      key={document.id}
                      analysisId={analysis.id}
                      document={document}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function UploadZone({
  analysisId,
  bucket,
  title,
  description
}: {
  analysisId: string;
  bucket: (typeof uploadBuckets)[number]["key"];
  title: string;
  description: string;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const sendFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) {
      return;
    }

    setMessage(null);
    setIsError(false);

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("bucket", bucket);

        Array.from(fileList).forEach((file) => {
          formData.append("files", file);
        });

        const response = await fetch(`/api/analyses/${analysisId}/upload`, {
          method: "POST",
          body: formData
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setMessage(payload?.error ?? "Falha no upload.");
          setIsError(true);
          return;
        }

        const payload = (await response.json().catch(() => null)) as
          | { queued?: number }
          | null;
        const queuedCount =
          typeof payload?.queued === "number" && payload.queued > 0
            ? payload.queued
            : fileList.length;
        setMessage(
          queuedCount === 1
            ? "Arquivo enviado. Processamento automatico em fila."
            : `${queuedCount} arquivos enviados. Processamento automatico em fila.`
        );
        setIsError(false);
        router.refresh();
      } catch {
        setMessage("Falha de comunicação durante o upload.");
        setIsError(true);
      } finally {
        if (inputRef.current) {
          inputRef.current.value = "";
        }
      }
    });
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
        sendFiles(event.dataTransfer.files);
      }}
    >
      <div className="absolute right-0 top-0 h-24 w-24 rounded-full bg-primary/5 blur-2xl" />
      <div className="relative flex items-start gap-4">
        <div className="inline-flex h-14 w-14 items-center justify-center rounded-[22px] border border-primary/10 bg-primary/10">
          <FileUp className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1">
          <p className="panel-label">Upload</p>
          <h3 className="mt-2 text-xl font-semibold">{title}</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
          <p className="mt-3 text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Aceita PDF, DOCX e TXT
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isPending}
            >
              {isPending ? "Enviando..." : "Selecionar arquivos"}
            </Button>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Ou arraste os arquivos para esta área.</p>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt"
            className="hidden"
            onChange={(event) => sendFiles(event.target.files)}
          />
          {message ? (
            <p
              className={`mt-4 rounded-2xl border px-4 py-3 text-sm ${
                isError
                  ? "border-destructive/20 bg-destructive/5 text-destructive"
                  : "border-success/20 bg-success/5 text-success"
              }`}
            >
              {message}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function DocumentRow({
  analysisId,
  document
}: {
  analysisId: string;
  document: UploadedDocumentView;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const extractionBadgeStatus =
    document.extractionStatus === "EXTRACTED"
      ? "COMPLETED"
      : document.extractionStatus === "PENDING"
        ? "OPEN"
        : "MANUAL_REVIEW";

  const updateCategory = (category: string) => {
    startTransition(async () => {
      setError(null);

      try {
        const response = await fetch(
          `/api/analyses/${analysisId}/documents/${document.id}`,
          {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json"
            },
            body: JSON.stringify({ category })
          }
        );

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(payload?.error ?? "Falha ao atualizar a categoria.");
          return;
        }

        router.refresh();
      } catch {
        setError("Falha de comunicação ao atualizar a categoria.");
      }
    });
  };

  return (
    <TableRow>
      <TableCell>
        <div className="space-y-1">
          <p className="font-semibold text-slate-900">{document.originalName}</p>
          <p className="text-xs text-muted-foreground">
            {formatFileSize(document.fileSizeBytes)} • {document.mimeType}
          </p>
          {document.notes ? (
            <p className="text-xs leading-5 text-muted-foreground">{document.notes}</p>
          ) : null}
          {error ? <p className="text-xs text-destructive">{error}</p> : null}
        </div>
      </TableCell>
      <TableCell className="min-w-[240px]">
        <Select
          value={document.category}
          onValueChange={(value) => updateCategory(value)}
          disabled={isPending}
        >
          <SelectTrigger>
            <SelectValue placeholder="Categoria" />
          </SelectTrigger>
          <SelectContent>
            {categoryOptions.map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell>
        <div className="space-y-2">
          <StatusBadge status={extractionBadgeStatus} />
          {document.extractionStatus === "PENDING" ? (
            <p className="text-xs text-muted-foreground">
              Em processamento pela fila assincrona.
            </p>
          ) : null}
          {document.extractionStatus === "FAILED" ? (
            <p className="text-xs text-destructive">
              Nao foi possivel extrair automaticamente. Reenvie o arquivo.
            </p>
          ) : null}
          {document.unreadable ? (
            <p className="text-xs text-destructive">Arquivo com baixa legibilidade.</p>
          ) : null}
        </div>
      </TableCell>
      <TableCell className="min-w-[190px]">
        <ConfidenceIndicator value={document.classificationConfidence} />
      </TableCell>
      <TableCell className="font-medium text-slate-700">
        {formatDateTime(document.uploadedAt)}
      </TableCell>
      <TableCell className="text-right text-xs text-muted-foreground">
        {DOCUMENT_CATEGORY_LABELS[document.category]}
      </TableCell>
    </TableRow>
  );
}
