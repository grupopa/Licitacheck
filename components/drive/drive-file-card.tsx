"use client";

import { Eye, FileText, Image, Trash2, Download } from "lucide-react";
import { formatFileSize, formatDateTime } from "@/lib/format";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import type { DriveFileItem } from "@/types/drive";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

function getStatusColor(status: string) {
  switch (status) {
    case "EXTRACTED":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "PENDING":
      return "bg-amber-100 text-amber-700 border-amber-200";
    case "MANUAL_REVIEW":
      return "bg-blue-100 text-blue-700 border-blue-200";
    case "FAILED":
      return "bg-rose-100 text-rose-700 border-rose-200";
    default:
      return "bg-neutral-100 text-foreground border-border";
  }
}

const BUCKET_LABELS: Record<string, string> = {
  EDITAL: "Edital",
  TERMO_REFERENCIA: "Termo",
  QUALIFICACAO: "Qualificação",
  PROPOSTA_CATALOGO: "Proposta"
};

interface DriveFileCardProps {
  item: DriveFileItem;
  onPreview: (item: DriveFileItem) => void;
  onDelete: (item: DriveFileItem) => void;
}

function FileIcon({ mimeType }: { mimeType: string }) {
  if (mimeType === "application/pdf") return <FileText className="h-5 w-5 text-neutral-600" />;
  if (mimeType.startsWith("image/")) return <Image className="h-5 w-5 text-neutral-600" />;
  return <FileText className="h-5 w-5 text-neutral-600" />;
}

export function DriveFileCard({ item, onPreview, onDelete }: DriveFileCardProps) {
  const isAnalysis = item.source === "analysis";
  const downloadUrl = `/api/drive/files/${item.id}/download?source=${item.source}`;

  return (
    <div className="group relative flex flex-col gap-3 rounded-2xl border border-border bg-background p-4 shadow-sm transition-all hover:border-neutral-300 hover:shadow-md">
      {/* Header: icon + name */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100">
          <FileIcon mimeType={item.mimeType} />
        </div>
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-sm font-semibold text-foreground"
            title={item.originalName}
          >
            {item.originalName}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {formatFileSize(item.fileSizeBytes)} • {formatDateTime(item.uploadedAt)}
          </p>
        </div>
      </div>

      {/* Meta info */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className="text-[10px]">
          {BUCKET_LABELS[item.bucket] ?? item.bucket}
        </Badge>
        {item.category && DOCUMENT_CATEGORY_LABELS[item.category] && (
          <Badge variant="secondary" className="text-[10px]">
            {DOCUMENT_CATEGORY_LABELS[item.category]}
          </Badge>
        )}
        {isAnalysis && "extractionStatus" in item && item.extractionStatus && (
          <Badge
            variant="outline"
            className={`text-[10px] ${getStatusColor(item.extractionStatus)}`}
          >
            {item.extractionStatus === "EXTRACTED" ? "Extraído" :
             item.extractionStatus === "PENDING" ? "Pendente" :
             item.extractionStatus === "MANUAL_REVIEW" ? "Revisão" :
             item.extractionStatus === "FAILED" ? "Falhou" :
             item.extractionStatus}
          </Badge>
        )}
      </div>

      {/* Opportunity link (analysis only) */}
      {isAnalysis && "opportunityTitle" in item && item.opportunityTitle && (
        <p className="text-xs text-muted-foreground truncate" title={item.opportunityTitle}>
          {item.opportunityTitle}
        </p>
      )}

      {/* Actions */}
      <div className="flex items-center gap-2 pt-1">
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={() => onPreview(item)}
        >
          <Eye className="h-3.5 w-3.5" />
          Ver
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          asChild
        >
          <a href={downloadUrl} download={item.originalName}>
            <Download className="h-3.5 w-3.5" />
            Baixar
          </a>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 text-xs text-destructive hover:text-destructive"
          onClick={() => onDelete(item)}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Excluir
        </Button>
      </div>
    </div>
  );
}
