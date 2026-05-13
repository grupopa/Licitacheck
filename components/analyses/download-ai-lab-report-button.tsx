"use client";

import { useState, useTransition } from "react";
import { Download } from "lucide-react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type DownloadAiLabReportButtonProps = {
  analysisId: string;
  label?: string;
  errorClassName?: string;
} & Omit<ButtonProps, "children" | "onClick">;

function resolveErrorMessage(rawText?: string) {
  if (!rawText?.trim()) {
    return "Não foi possível baixar o PDF agora. Tente novamente em instantes.";
  }

  const normalized = rawText.toLowerCase();
  if (normalized.includes("unavailable") || normalized.includes("indispon")) {
    return "O PDF do AI LAB está indisponível no momento. Tente novamente em instantes.";
  }

  return rawText;
}

export function DownloadAiLabReportButton({
  analysisId,
  label = "Baixar relatório AI LAB em PDF",
  className,
  errorClassName,
  ...buttonProps
}: DownloadAiLabReportButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const onDownload = () => {
    startTransition(async () => {
      setError(null);

      try {
        const response = await fetch(`/api/analyses/${analysisId}/ai-lab-report.pdf`, {
          method: "GET",
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(resolveErrorMessage(payload?.error));
          return;
        }

        const blob = await response.blob();
        const contentDisposition = response.headers.get("content-disposition") ?? "";
        const filenameMatch = /filename="?([^\"]+)"?/i.exec(contentDisposition);
        const filename = filenameMatch?.[1] ?? `relatorio-analise-edital-${analysisId}.pdf`;

        const objectUrl = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = objectUrl;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(objectUrl);
      } catch {
        setError("Falha de comunicação ao baixar o PDF do AI LAB.");
      }
    });
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        onClick={onDownload}
        disabled={isPending}
        className={cn("gap-2", className)}
        {...buttonProps}
      >
        <Download className={cn("h-4 w-4", isPending ? "animate-pulse" : "")} />
        {isPending ? "Baixando PDF..." : label}
      </Button>
      {error ? <p className={cn("text-xs text-destructive", errorClassName)}>{error}</p> : null}
    </div>
  );
}
