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
  endpoint?: "rerun" | "reextract";
} & Omit<ButtonProps, "children" | "onClick">;

export function RerunAnalysisButton({
  analysisId,
  idleLabel = "Reprocessar análise",
  pendingLabel = "Reprocessando...",
  className,
  errorClassName,
  endpoint = "rerun",
  ...buttonProps
}: RerunAnalysisButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const rerun = () => {
    startTransition(async () => {
      setError(null);

      try {
        const response = await fetch(`/api/analyses/${analysisId}/${endpoint}`, {
          method: "POST"
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string; details?: unknown; code?: string }
            | null;
          setError(formatApiError(payload, endpoint));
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

export function ReextractDocumentButton(props: Omit<RerunAnalysisButtonProps, "endpoint">) {
  return (
    <RerunAnalysisButton
      {...props}
      endpoint="reextract"
      idleLabel={props.idleLabel ?? "Reextrair documento"}
      pendingLabel={props.pendingLabel ?? "Reextraindo..."}
    />
  );
}

function formatApiError(
  payload: { error?: string; details?: unknown; code?: string } | null,
  endpoint: "rerun" | "reextract"
) {
  const fallback =
    endpoint === "reextract"
      ? "Falha ao reextrair o documento."
      : "Falha ao reprocessar a análise.";
  const message = payload?.error?.trim() || fallback;
  const detail =
    typeof payload?.details === "string" && payload.details.trim()
      ? payload.details.trim()
      : null;

  if (!detail || detail === message) {
    return message;
  }

  return `${message} ${detail}`;
}
