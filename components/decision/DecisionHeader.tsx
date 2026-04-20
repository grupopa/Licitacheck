import { AlertCircle, CheckCircle2, HelpCircle, XCircle } from "lucide-react";

import { DecisionFinal } from "@/src/modules/decision-engine/domain/decision.enums";
import type { DecisionEngineOutput } from "@/src/modules/decision-engine/domain/decision.types";
import { cn } from "@/lib/utils";

type DecisionTone = {
  icon: typeof CheckCircle2;
  dot: string;
  shell: string;
  badge: string;
  text: string;
  label: string;
};

const decisionTone: Record<DecisionFinal, DecisionTone> = {
  [DecisionFinal.PARTICIPAR]: {
    icon: CheckCircle2,
    dot: "bg-[#16A34A]",
    shell: "border-[#86EFAC] bg-[#F0FDF4]",
    badge: "bg-[#16A34A] text-white",
    text: "text-[#166534]",
    label: "Decisão favorável"
  },
  [DecisionFinal.PARTICIPAR_COM_RESSALVAS]: {
    icon: AlertCircle,
    dot: "bg-[#D97706]",
    shell: "border-[#FDE68A] bg-[#FFFBEB]",
    badge: "bg-[#D97706] text-white",
    text: "text-[#92400E]",
    label: "Participação condicionada"
  },
  [DecisionFinal.NAO_PARTICIPAR]: {
    icon: XCircle,
    dot: "bg-[#DC2626]",
    shell: "border-[#FECACA] bg-[#FEF2F2]",
    badge: "bg-[#DC2626] text-white",
    text: "text-[#991B1B]",
    label: "Descarte recomendado"
  },
  [DecisionFinal.REVISAR_MANUALMENTE]: {
    icon: HelpCircle,
    dot: "bg-[#9CA3AF]",
    shell: "border-[#D1D5DB] bg-[#F9FAFB]",
    badge: "bg-[#4B5563] text-white",
    text: "text-[#374151]",
    label: "Revisão obrigatória"
  }
};

export function getDecisionTone(decision: DecisionFinal) {
  return decisionTone[decision] ?? decisionTone[DecisionFinal.REVISAR_MANUALMENTE];
}

export function DecisionHeader({
  output,
  className
}: {
  output: Pick<DecisionEngineOutput, "decision" | "headline" | "subheadline" | "commercialVerdict">;
  className?: string;
}) {
  const tone = getDecisionTone(output.decision);
  const Icon = tone.icon;

  return (
    <header className={cn("rounded-lg border px-5 py-6 shadow-[0_18px_42px_-32px_rgba(15,23,42,0.45)]", tone.shell, className)}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <div className={cn("inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold", tone.badge)}>
            <Icon className="h-4 w-4" />
            {tone.label}
          </div>
          <div className="flex items-center gap-3">
            <span className={cn("h-4 w-4 shrink-0 rounded-full shadow-[0_0_0_6px_rgba(255,255,255,0.7)]", tone.dot)} />
            <h2 className={cn("text-4xl font-black leading-tight md:text-5xl", tone.text)}>{output.headline}</h2>
          </div>
          <p className="line-clamp-2 max-w-3xl text-base font-medium leading-6 text-[#1F2937]">{output.subheadline}</p>
        </div>
        <div className="shrink-0 rounded-md border border-white/80 bg-white/80 px-3 py-2 text-sm font-semibold text-[#111827] shadow-sm">
          {output.commercialVerdict}
        </div>
      </div>
    </header>
  );
}
