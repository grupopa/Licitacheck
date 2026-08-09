"use client";

import { cn } from "@/lib/utils";

const STAGES = [
  { key: "PROPOSTA_ENVIADA", label: "Proposta", progress: 30 },
  { key: "RESULTADO_LICITACAO", label: "Resultado", progress: 50 },
  { key: "EM_ENTREGA", label: "Entrega", progress: 65 },
  { key: "CONTRATADA", label: "Contrato", progress: 80 },
  { key: "HOMOLOGADA", label: "Homologação", progress: 90 },
  { key: "FINALIZADA", label: "Finalizado", progress: 100 },
] as const;

type StageKey = (typeof STAGES)[number]["key"];

interface ContractProgressBarProps {
  currentStage: string | null;
  className?: string;
}

function getStageIndex(stage: string | null): number {
  if (!stage) return -1;
  return STAGES.findIndex((s) => s.key === stage);
}

function getProgressColor(progress: number): string {
  if (progress >= 100) return "bg-emerald-500";
  if (progress >= 80) return "bg-blue-500";
  if (progress >= 50) return "bg-amber-500";
  return "bg-slate-400";
}

export function ContractProgressBar({ currentStage, className }: ContractProgressBarProps) {
  const currentIndex = getStageIndex(currentStage);
  const currentProgress = currentIndex >= 0 ? STAGES[currentIndex].progress : 0;

  return (
    <div className={cn("space-y-3", className)}>
      {/* Progress bar */}
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/10">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-700",
            getProgressColor(currentProgress)
          )}
          style={{ width: `${currentProgress}%` }}
        />
      </div>

      {/* Stage labels */}
      <div className="flex justify-between">
        {STAGES.map((stage, i) => {
          const isActive = i === currentIndex;
          const isCompleted = i < currentIndex;

          return (
            <div
              key={stage.key}
              className={cn(
                "flex flex-col items-center gap-1 text-xs",
                isActive
                  ? "font-semibold text-foreground"
                  : isCompleted
                    ? "text-muted-foreground"
                    : "text-muted-foreground/50"
              )}
            >
              <div
                className={cn(
                  "h-2 w-2 rounded-full",
                  isActive
                    ? "bg-foreground"
                    : isCompleted
                      ? "bg-neutral-100-foreground"
                      : "bg-neutral-100-foreground/30"
                )}
              />
              <span className="hidden sm:inline">{stage.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
