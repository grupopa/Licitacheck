"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCcw } from "lucide-react";

import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type RerunAnalysisButtonProps = {
  analysisId: string;
  idleLabel?: string;
  pendingLabel?: string;
  errorClassName?: string;
} & Omit<ButtonProps, "children" | "onClick">;

export function RerunAnalysisButton({
  analysisId,
  idleLabel = "Reprocessar análise",
  pendingLabel = "Reprocessando...",
  className,
  errorClassName,
  ...buttonProps
}: RerunAnalysisButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const rerun = () => {
    startTransition(async () => {
      setError(null);

      try {
        const response = await fetch(`/api/analyses/${analysisId}/rerun`, {
          method: "POST"
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(payload?.error ?? "Falha ao reprocessar a análise.");
          return;
        }

        router.refresh();
      } catch {
        setError("Falha de comunicação ao reprocessar a análise.");
      }
    });
  };

  return (
    <div className="space-y-2">
      <Button
        type="button"
        onClick={rerun}
        disabled={isPending}
        className={cn("gap-2", className)}
        {...buttonProps}
      >
        <RefreshCcw className={cn("h-4 w-4", isPending ? "animate-spin" : "")} />
        {isPending ? pendingLabel : idleLabel}
      </Button>
      {error ? (
        <p className={cn("text-xs text-destructive", errorClassName)}>{error}</p>
      ) : null}
    </div>
  );
}
