"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Package,
  ScrollText,
  Target,
  Truck,
  XCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { OpportunityPipelineStage } from "@/lib/opportunity-pipeline";

type PostDecisionStatusCardProps = {
  opportunityId: string;
  stage: OpportunityPipelineStage;
  className?: string;
};

const STAGE_ORDER: OpportunityPipelineStage[] = [
  "PROPOSTA_ENVIADA",
  "RESULTADO_LICITACAO",
  "EM_ENTREGA",
  "CONTRATADA",
  "HOMOLOGADA",
  "FINALIZADA",
];

const STAGE_CONFIG: Record<
  OpportunityPipelineStage,
  {
    label: string;
    description: string;
    nextStep: string;
    icon: React.ComponentType<{ className?: string }>;
    color: string;
    bgColor: string;
    borderColor: string;
    progressPercent: number;
  }
> = {
  NOVA_OPORTUNIDADE: { label: "Nova", description: "", nextStep: "", icon: Target, color: "text-primary", bgColor: "bg-primary/10", borderColor: "border-blue-500/20", progressPercent: 0 },
  EM_TRIAGEM: { label: "Triagem", description: "", nextStep: "", icon: Target, color: "text-amber-600", bgColor: "bg-amber-50", borderColor: "border-amber-500/20", progressPercent: 5 },
  EM_ANALISE: { label: "Análise", description: "", nextStep: "", icon: Target, color: "text-purple-400", bgColor: "bg-purple-500/10", borderColor: "border-purple-500/20", progressPercent: 10 },
  APROVADA: { label: "Aprovada", description: "", nextStep: "", icon: Target, color: "text-emerald-600", bgColor: "bg-emerald-50", borderColor: "border-emerald-500/20", progressPercent: 20 },
  DESCARTADA: { label: "Descartada", description: "", nextStep: "", icon: XCircle, color: "text-muted-foreground", bgColor: "bg-neutral-100", borderColor: "border-slate-500/20", progressPercent: 0 },
  ACOMPANHAMENTO: { label: "Acompanhamento", description: "", nextStep: "", icon: Target, color: "text-cyan-400", bgColor: "bg-cyan-500/10", borderColor: "border-cyan-500/20", progressPercent: 15 },
  GANHA: { label: "Ganha", description: "Venceu a licitação", nextStep: "Registrar contrato", icon: CheckCircle2, color: "text-emerald-600", bgColor: "bg-emerald-50", borderColor: "border-emerald-500/20", progressPercent: 50 },
  FAILED: { label: "Falhou", description: "", nextStep: "", icon: XCircle, color: "text-red-600", bgColor: "bg-red-50", borderColor: "border-red-500/20", progressPercent: 0 },
  PROPOSTA_ENVIADA: {
    label: "Proposta enviada",
    description: "Aguardando sessão pública e resultado.",
    nextStep: "Acompanhar sessão pública",
    icon: FileText,
    color: "text-primary",
    bgColor: "bg-primary/10",
    borderColor: "border-blue-500/20",
    progressPercent: 30,
  },
  RESULTADO_LICITACAO: {
    label: "Resultado",
    description: "Registrar se ganhou ou perdeu.",
    nextStep: "Registrar resultado",
    icon: Target,
    color: "text-amber-600",
    bgColor: "bg-amber-50",
    borderColor: "border-amber-500/20",
    progressPercent: 50,
  },
  EM_ENTREGA: {
    label: "Em entrega",
    description: "Execução/entrega em andamento.",
    nextStep: "Registrar entrega e acompanhar contrato",
    icon: Truck,
    color: "text-orange-400",
    bgColor: "bg-orange-500/10",
    borderColor: "border-orange-500/20",
    progressPercent: 65,
  },
  CONTRATADA: {
    label: "Contratada",
    description: "Contrato assinado e vigente.",
    nextStep: "Acompanhar entregas e pagamentos",
    icon: ScrollText,
    color: "text-emerald-600",
    bgColor: "bg-emerald-50",
    borderColor: "border-emerald-500/20",
    progressPercent: 80,
  },
  HOMOLOGADA: {
    label: "Homologada",
    description: "Obra/serviço entregue e homologado.",
    nextStep: "Aguardar pagamento final",
    icon: Package,
    color: "text-teal-400",
    bgColor: "bg-teal-500/10",
    borderColor: "border-teal-500/20",
    progressPercent: 90,
  },
  FINALIZADA: {
    label: "Finalizada",
    description: "Contrato encerrado.",
    nextStep: "Nenhuma ação pendente",
    icon: CheckCircle2,
    color: "text-muted-foreground",
    bgColor: "bg-neutral-100",
    borderColor: "border-slate-500/20",
    progressPercent: 100,
  },
  PERDIDA: {
    label: "Perdida",
    description: "Não ganhou esta licitação.",
    nextStep: "Buscar novas oportunidades",
    icon: XCircle,
    color: "text-red-600",
    bgColor: "bg-red-50",
    borderColor: "border-red-500/20",
    progressPercent: 0,
  },
};

const NEXT_STAGE_MAP: Partial<Record<OpportunityPipelineStage, OpportunityPipelineStage>> = {
  PROPOSTA_ENVIADA: "RESULTADO_LICITACAO",
  RESULTADO_LICITACAO: "EM_ENTREGA",
  EM_ENTREGA: "CONTRATADA",
  CONTRATADA: "HOMOLOGADA",
  HOMOLOGADA: "FINALIZADA",
};

export function PostDecisionStatusCard({
  opportunityId,
  stage,
  className,
}: PostDecisionStatusCardProps) {
  const router = useRouter();
  const [advancing, setAdvancing] = useState(false);
  const [advanceError, setAdvanceError] = useState(false);
  const config = STAGE_CONFIG[stage];

  if (!STAGE_ORDER.includes(stage) && stage !== "GANHA" && stage !== "PERDIDA" && stage !== "FINALIZADA") {
    return null;
  }

  const Icon = config.icon;
  const nextStage = NEXT_STAGE_MAP[stage];

  const handleAdvance = async () => {
    if (!nextStage) return;
    setAdvancing(true);
    setAdvanceError(false);
    try {
      const res = await fetch(`/api/opportunities/${opportunityId}/pipeline-stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: nextStage }),
      });
      if (res.ok) {
        router.refresh();
      } else {
        setAdvanceError(true);
      }
    } catch {
      setAdvanceError(true);
    } finally {
      setAdvancing(false);
    }
  };

  return (
    <div
      className={cn(
        "rounded-xl border p-4",
        config.borderColor,
        config.bgColor,
        className
      )}
    >
      <div className="flex items-center gap-3">
        <div className={cn("flex h-9 w-9 items-center justify-center rounded-lg", config.bgColor)}>
          <Icon className={cn("h-5 w-5", config.color)} />
        </div>
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-semibold", config.color)}>{config.label}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">{config.description}</p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Progresso</span>
          <span>{config.progressPercent}%</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/15">
          <div
            className={cn("h-full rounded-full transition-all", config.color.replace("text-", "bg-"))}
            style={{ width: `${config.progressPercent}%` }}
          />
        </div>
      </div>

      {advanceError && (
        <p className="mt-2 text-xs text-rose-600">Falha ao avançar etapa. Tente novamente.</p>
      )}

      {/* Next step */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Próximo:</span> {config.nextStep}
        </p>
        {nextStage && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs"
            onClick={handleAdvance}
            disabled={advancing}
          >
            {advancing ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <ArrowRight className="h-3 w-3" />
            )}
            Avançar
          </Button>
        )}
      </div>
    </div>
  );
}
