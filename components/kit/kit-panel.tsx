"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileArchive,
  Loader2,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ChecklistItem = {
  tipo: string;
  status: "pronto" | "pendente" | "vencido";
  documento?: {
    id: string;
    nome: string;
    vencidoEm: string;
    diasParaVencer: number;
  };
  avisos: string[];
};

type KitPanelProps = {
  opportunityId: string;
  className?: string;
};

const DOC_LABELS: Record<string, string> = {
  CNPJ: "Cartão CNPJ",
  CERTIDAO_FEDERAL: "Certidão Federal",
  CERTIDAO_ESTADUAL: "Certidão Estadual",
  CERTIDAO_MUNICIPAL: "Certidão Municipal",
  FGTS: "FGTS",
  CNDT: "CNDT",
  FALENCIA_CONCORDATA: "Falência/Concordata",
  ATESTADO_CAPACIDADE_TECNICA: "Atestado Técnico",
  DECLARACAO: "Declarações",
  CONTRATO_SOCIAL: "Contrato Social",
  BALANCO_PATRIMONIAL: "Balanço Patrimonial",
};

function StatusIcon({ status }: { status: ChecklistItem["status"] }) {
  if (status === "pronto")
    return <CheckCircle2 className="h-4 w-4 text-emerald-400" />;
  if (status === "vencido")
    return <XCircle className="h-4 w-4 text-red-400" />;
  return <Clock className="h-4 w-4 text-amber-400" />;
}

export function KitPanel({ opportunityId, className }: KitPanelProps) {
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  const fetchChecklist = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/kit/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunityId }),
      });

      if (res.status === 409) {
        const data = await res.json();
        setChecklist(data.checklist ?? []);
        setAvisos(data.avisos ?? []);
        setError(data.error ?? "Documentos pendentes ou vencidos.");
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Falha ao verificar checklist.");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);
      setChecklist([]);
      setAvisos([]);
    } catch {
      setError("Erro de conexão ao verificar checklist.");
    } finally {
      setLoading(false);
    }
  }, [opportunityId]);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch(`/api/kit/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunityId }),
      });

      if (res.status === 409) {
        const data = await res.json();
        setChecklist(data.checklist ?? []);
        setAvisos(data.avisos ?? []);
        setError(data.error ?? "Documentos pendentes ou vencidos.");
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Falha ao gerar kit.");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setDownloadUrl(url);

      const contentDisposition = res.headers.get("Content-Disposition");
      const fileName = contentDisposition?.match(/filename="(.+)"/)?.[1] ?? "kit.zip";
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
    } catch {
      setError("Erro de conexão ao gerar kit.");
    } finally {
      setGenerating(false);
    }
  };

  const readyCount = checklist.filter((c) => c.status === "pronto").length;
  const totalCount = checklist.length;
  const hasExpired = checklist.some((c) => c.status === "vencido");
  const allReady = totalCount > 0 && readyCount === totalCount;

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card p-4",
        className
      )}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-500/10">
          <FileArchive className="h-5 w-5 text-purple-400" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">
            Kit de Participação
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Documentos + Proposta em um ZIP assinado
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <p className="text-xs text-amber-200">{error}</p>
        </div>
      )}

      {checklist.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Documentos obrigatórios</span>
            <span>
              {readyCount}/{totalCount} prontos
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                hasExpired
                  ? "bg-red-400"
                  : allReady
                    ? "bg-emerald-400"
                    : "bg-amber-400"
              )}
              style={{ width: `${totalCount > 0 ? (readyCount / totalCount) * 100 : 0}%` }}
            />
          </div>
          <div className="mt-2 space-y-1">
            {checklist.map((item) => (
              <div
                key={item.tipo}
                className="flex items-center gap-2 text-xs"
              >
                <StatusIcon status={item.status} />
                <span className="flex-1 truncate text-muted-foreground">
                  {DOC_LABELS[item.tipo] ?? item.tipo}
                </span>
                {item.documento && (
                  <span
                    className={cn(
                      "text-[10px]",
                      item.status === "vencido"
                        ? "text-red-400"
                        : item.documento.diasParaVencer <= 30
                          ? "text-amber-400"
                          : "text-muted-foreground"
                    )}
                  >
                    {item.status === "vencido"
                      ? "Vencido"
                      : `${item.documento.diasParaVencer}d`}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {avisos.length > 0 && (
        <div className="mt-2 space-y-1">
          {avisos.map((aviso, i) => (
            <p key={i} className="text-[10px] text-amber-300">
              {aviso}
            </p>
          ))}
        </div>
      )}

      <div className="mt-3 flex gap-2">
        {downloadUrl ? (
          <Button asChild size="sm" className="h-8 gap-1.5 text-xs">
            <a href={downloadUrl} download="kit-participacao.zip">
              <Download className="h-3.5 w-3.5" />
              Baixar Kit ZIP
            </a>
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-xs"
            onClick={handleGenerate}
            disabled={generating || loading}
          >
            {generating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileArchive className="h-3.5 w-3.5" />
            )}
            Gerar Kit ZIP
          </Button>
        )}
      </div>
    </div>
  );
}
