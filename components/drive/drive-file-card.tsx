"use client";

import { Eye, FileText, Image, Trash2, Download } from "lucide-react";
import { formatFileSize, formatDateTime } from "@/lib/format";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import type { DriveFileItem } from "@/types/drive";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal } from "lucide-react";

function getFileIcon(mimeType: string) {
  if (mimeType === "application/pdf") return FileText;
  if (mimeType.startsWith("image/")) return Image;
  return FileText;
}

function getStatusColor(status: string) {
  switch (status) {
    case "EXTRACTED": return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "PENDING": return "bg-amber-100 text-amber-700 border-amber-200";
    case "FAILED": return "bg-rose-100 text-rose-700 border-rose-200";
    case "MANUAL_REVIEW": return "bg-blue-100 text-blue-700 border-blue-200";
    default: return "bg-neutral-100 text-neutral-600 border-neutral-200";
  }
}

function getBucketColor(bucket: string) {
  switch (bucket) {
    case "EDITAL": return "bg-violet-100 text-violet-700 border-violet-200";
    case "TERMO_REFERENCIA": return "bg-cyan-100 text-cyan-700 border-cyan-200";
    case "QUALIFICACAO": return "bg-teal-100 text-teal-700 border-teal-200";
    case "PROPOSTA_CATALOGO": return "bg-amber-100 text-amber-700 border-amber-200";
    default: return "bg-neutral-100 text-neutral-600 border-neutral-200";
  }
}

const BUCKET_SHORT_LABELS: Record<string, string> = {
  EDITAL: "Edital",
  TERMO_REFERENCIA: "TR",
  QUALIFICACAO: "Qualif.",
  PROPOSTA_CATALOGO: "Proposta"
};

interface DriveFileCardProps {
  item: DriveFileItem;
  onPreview: (item: DriveFileItem) => void;
  onDelete: (item: DriveFileItem) => void;
}

export function DriveFileCard({ item, onPreview, onDelete }: DriveFileCardProps) {
  const Icon = getFileIcon(item.mimeType);
  const isAnalysis = item.source === "analysis";
  const downloadUrl = `/api/drive/files/${item.id}/download?source=${item.source}`;

  return (
    <div className="group relative flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm transition-all hover:border-neutral-300 hover:shadow-md">
      {/* Header: icon + name */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100">
          <Icon className="h-5 w-5 text-neutral-600" />
        </div>
        <div className="min-w-0 flex-1">
          <p
            className="truncate text-sm font-semibold text-neutral-900"
            title={item.originalName}
          >
            {item.originalName}
          </p>
          <p className="mt-0.5 text-xs text-neutral-500">
            {formatFileSize(item.fileSizeBytes)} • {formatDateTime(item.uploadedAt)}
          </p>
        </div>
      </div>

      {/* Badges */}
      <div className="flex flex-wrap gap-1.5">
        <Badge
          variant="outline"
          className={`text-xs ${getBucketColor(item.bucket)}`}
        >
          {BUCKET_SHORT_LABELS[item.bucket] ?? item.bucket}
        </Badge>
        <Badge variant="outline" className="text-xs bg-neutral-50 text-neutral-600 border-neutral-200">
          {DOCUMENT_CATEGORY_LABELS[item.category] ?? item.category}
        </Badge>
        {isAnalysis && "extractionStatus" in item && (
          <Badge
            variant="outline"
            className={`text-xs ${getStatusColor(item.extractionStatus)}`}
          >
            {item.extractionStatus === "EXTRACTED" ? "Lido" :
             item.extractionStatus === "PENDING" ? "Pendente" :
             item.extractionStatus === "FAILED" ? "Falhou" :
             item.extractionStatus === "MANUAL_REVIEW" ? "Revisão" : item.extractionStatus}
          </Badge>
        )}
      </div>

      {/* Opportunity context */}
      {isAnalysis && item.opportunityTitle && (
        <p className="line-clamp-2 text-xs text-neutral-500">
          {item.opportunityTitle}
        </p>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-1 border-t border-neutral-100 pt-3">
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
