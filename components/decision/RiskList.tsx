import { AlertTriangle, Circle, ShieldAlert } from "lucide-react";

import { RiskLevel } from "@/src/modules/decision-engine/domain/decision.enums";
import type { DecisionEngineOutput, DecisionRisk } from "@/src/modules/decision-engine/domain/decision.types";
import { cn } from "@/lib/utils";

const riskLevelLabel: Record<RiskLevel, string> = {
  [RiskLevel.BAIXO]: "BAIXO",
  [RiskLevel.MEDIO]: "MÉDIO",
  [RiskLevel.ALTO]: "ALTO",
  [RiskLevel.CRITICO]: "CRÍTICO"
};

const riskLevelClass: Record<RiskLevel, string> = {
  [RiskLevel.BAIXO]: "border-[#E5E7EB] bg-[#F8FAFC] text-[#475569]",
  [RiskLevel.MEDIO]: "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]",
  [RiskLevel.ALTO]: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]",
  [RiskLevel.CRITICO]: "border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]"
};

function riskText(risk: DecisionRisk) {
  return risk.recommendation || risk.description || risk.title;
}

function inferRiskLevelFromText(value: string): RiskLevel {
  if (/prazo|bloqueio|obrigatório|obrigatorio/i.test(value)) return RiskLevel.ALTO;
  return RiskLevel.MEDIO;
}

function getRiskLevel(risk: DecisionRisk) {
  return risk.level ?? inferRiskLevelFromText(riskText(risk));
}

function RiskItem({ risk }: { risk: DecisionRisk }) {
  const level = getRiskLevel(risk);
  const isHigh = level === RiskLevel.CRITICO || level === RiskLevel.ALTO;
  const isMedium = level === RiskLevel.MEDIO;
  const Icon = isHigh ? ShieldAlert : isMedium ? AlertTriangle : Circle;
  const iconClassName = isHigh ? "text-[#DC2626]" : isMedium ? "text-[#D97706]" : "text-[#94A3B8]";

  return (
    <li className={cn("flex gap-3 rounded-lg border px-4 py-3 shadow-sm", riskLevelClass[level])}>
      <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", iconClassName)} />
      <div className="min-w-0">
        <p className="text-sm font-bold leading-6">
          <span>{riskLevelLabel[level]}</span>
          <span className="px-1.5">—</span>
          <span>{risk.title}</span>
        </p>
        <p className="line-clamp-2 text-sm leading-6 opacity-90">{riskText(risk)}</p>
      </div>
    </li>
  );
}

export function RiskList({
  risks,
  riskHighlights,
  className
}: {
  risks: DecisionEngineOutput["risks"];
  riskHighlights?: DecisionEngineOutput["riskHighlights"];
  className?: string;
}) {
  const topRisks = risks.slice(0, 3);
  const fallbackHighlights = riskHighlights?.filter(Boolean).slice(0, 3) ?? [];

  if (topRisks.length === 0 && fallbackHighlights.length === 0) return null;

  return (
    <section className={cn("space-y-3", className)}>
      <h3 className="text-lg font-bold text-[#111827]">Pontos de risco</h3>
      {topRisks.length > 0 ? (
        <ul className="grid gap-2.5">
          {topRisks.map((risk) => (
            <RiskItem key={risk.id} risk={risk} />
          ))}
        </ul>
      ) : (
        <ul className="grid gap-2.5">
          {fallbackHighlights.map((highlight, index) => (
            <li
              key={`${highlight}-${index}`}
              className="flex gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm font-bold leading-6 text-[#991B1B] shadow-sm"
            >
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <span className="line-clamp-2">
                ALTO — {highlight}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
