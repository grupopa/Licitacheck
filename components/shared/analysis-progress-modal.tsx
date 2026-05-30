"use client";

import { CheckCircle2, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type AnalysisProgressModalStatus = "running" | "success" | "error";

type AnalysisProgressModalProps = {
  open: boolean;
  title: string;
  subtitle?: string | null;
  steps: string[];
  activeStep: number;
  status: AnalysisProgressModalStatus;
  progressPercent: number;
  errorMessage?: string | null;
  successMessage?: string | null;
  onClose?: () => void;
  zIndexClassName?: string;
  eyebrow?: string;
};

export function AnalysisProgressModal({
  open,
  title,
  subtitle,
  steps,
  activeStep,
  status,
  progressPercent,
  errorMessage,
  successMessage,
  onClose,
  zIndexClassName = "z-[90]",
  eyebrow = "Analise assistida"
}: AnalysisProgressModalProps) {
  if (!open) {
    return null;
  }

  return (
    <div className={cn("fixed inset-0 flex items-center justify-center bg-slate-950/45 p-4", zIndexClassName)}>
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#1E3A8A]/40 bg-white shadow-2xl">
        <div className="bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#0EA5E9] px-5 py-4 text-foreground">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground/80">
            {eyebrow}
          </p>
          <h3 className="mt-1 text-lg font-semibold">{title}</h3>
          {subtitle ? <p className="mt-1 line-clamp-2 text-sm text-foreground/90">{subtitle}</p> : null}
        </div>

        <div className="space-y-3 p-5">
          <div className="h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                status === "error"
                  ? "bg-rose-500"
                  : status === "success"
                    ? "bg-emerald-500"
                    : "bg-gradient-to-r from-[#22C55E] via-[#2563EB] to-[#0EA5E9]"
              )}
              style={{
                width: `${Math.max(0, Math.min(100, Math.round(progressPercent)))}%`
              }}
            />
          </div>

          <div className="space-y-1.5">
            {steps.map((step, index) => {
              const isDone = index < activeStep || status === "success";
              const isCurrent = index === activeStep && status === "running";

              return (
                <p
                  key={`${step}-${index}`}
                  className={cn(
                    "flex items-center gap-2 text-sm",
                    isDone ? "text-emerald-700" : isCurrent ? "text-primary" : "text-muted-foreground"
                  )}
                >
                  {isDone ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : isCurrent ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#CBD5E1] text-[10px]">
                      {index + 1}
                    </span>
                  )}
                  {step}
                </p>
              );
            })}
          </div>

          {status === "error" && errorMessage ? (
            <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {errorMessage}
            </div>
          ) : null}

          {status === "success" && successMessage ? (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {successMessage}
            </div>
          ) : null}

          {onClose ? (
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                {status === "running" ? "Continuar em segundo plano" : "Fechar"}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
