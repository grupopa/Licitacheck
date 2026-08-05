"use client";

import { X, Download, FileText, Image } from "lucide-react";
import { formatFileSize } from "@/lib/format";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import type { DriveFileItem } from "@/types/drive";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface DrivePreviewModalProps {
  item: DriveFileItem | null;
  onClose: () => void;
}

const BUCKET_LABELS: Record<string, string> = {
  EDITAL: "Edital",
  TERMO_REFERENCIA: "Termo de Referência",
  QUALIFICACAO: "Qualificação",
  PROPOSTA_CATALOGO: "Proposta / Catálogo"
};

export function DrivePreviewModal({ item, onClose }: DrivePreviewModalProps) {
  if (!item) return null;

  const downloadUrl = `/api/drive/files/${item.id}/download?source=${item.source}`;
  const isPdf = item.mimeType === "application/pdf";
  const isImage = item.mimeType.startsWith("image/");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-4">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-neutral-900">{item.originalName}</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-xs">
                {BUCKET_LABELS[item.bucket] ?? item.bucket}
              </Badge>
              <Badge variant="outline" className="text-xs bg-neutral-50">
                {DOCUMENT_CATEGORY_LABELS[item.category] ?? item.category}
              </Badge>
              <span className="text-xs text-neutral-500">{formatFileSize(item.fileSizeBytes)}</span>
            </div>
          </div>
          <div className="ml-4 flex shrink-0 gap-2">
            <Button asChild size="sm" variant="outline">
              <a href={downloadUrl} download={item.originalName}>
                <Download className="mr-1.5 h-4 w-4" />
                Baixar
              </a>
            </Button>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto">
          {isPdf ? (
            <iframe
              src={downloadUrl}
              className="h-[70vh] w-full border-0"
              title={item.originalName}
            />
          ) : isImage ? (
            <div className="flex items-center justify-center bg-neutral-50 p-4">
              <img
                src={downloadUrl}
                alt={item.originalName}
                className="max-h-[70vh] max-w-full object-contain"
              />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-neutral-100">
                <FileText className="h-10 w-10 text-neutral-400" />
              </div>
              <div>
                <p className="text-sm font-medium text-neutral-700">
                  Prévia não disponível
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  {item.mimeType} — baixe o arquivo para visualizar.
                </p>
              </div>
              <Button asChild>
                <a href={downloadUrl} download={item.originalName}>
                  <Download className="mr-1.5 h-4 w-4" />
                  Baixar arquivo
                </a>
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
