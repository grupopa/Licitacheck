"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type GenerateAiReportButtonProps = {
  analysisId: string;
  idleLabel?: string;
  pendingLabel?: string;
  errorClassName?: string;
} & Omit<ButtonProps, "children" | "onClick">;

export function GenerateAiReportButton({
  analysisId,
  idleLabel = "Gerar relatorio IA",
  pendingLabel = "Gerando relatorio IA...",
  className,
  errorClassName,
  ...buttonProps
}: GenerateAiReportButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const generate = () => {
    startTransition(async () => {
      setError(null);

      try {
        const response = await fetch(`/api/analyses/${analysisId}/generate-ai-report`, {
          method: "POST"
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(payload?.error ?? "Falha ao gerar relatorio IA.");
          return;
        }

        router.refresh();
      } catch {
        setError("Falha de comunicacao ao gerar relatorio IA.");
      }
    });
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        onClick={generate}
        disabled={isPending}
        className={cn("gap-2", className)}
        {...buttonProps}
      >
        <Sparkles className={cn("h-4 w-4", isPending ? "animate-pulse" : "")} />
        {isPending ? pendingLabel : idleLabel}
      </Button>
      {error ? <p className={cn("text-xs text-destructive", errorClassName)}>{error}</p> : null}
    </div>
  );
}
