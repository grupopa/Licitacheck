"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

import { AnalysisProgressModal } from "@/components/shared/analysis-progress-modal";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type GenerateAiReportButtonProps = {
  analysisId: string;
  idleLabel?: string;
  pendingLabel?: string;
  errorClassName?: string;
  showProgressModal?: boolean;
} & Omit<ButtonProps, "children" | "onClick">;

const reportGenerationSteps = [
  "Importando oportunidade para o pipeline",
  "Consolidando metadados e documentos",
  "Gerando analise com IA",
  "Finalizando e abrindo relatorio"
] as const;

export function GenerateAiReportButton({
  analysisId,
  idleLabel = "Gerar relatorio IA",
  pendingLabel = "Gerando relatorio IA...",
  className,
  errorClassName,
  showProgressModal = true,
  ...buttonProps
}: GenerateAiReportButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [modalStatus, setModalStatus] = useState<"running" | "success" | "error">("running");

  const generate = () => {
    startTransition(async () => {
      setError(null);
      if (showProgressModal) {
        setShowModal(true);
        setActiveStep(0);
        setModalStatus("running");
      }

      const progressInterval = window.setInterval(() => {
        setActiveStep((current) => Math.min(current + 1, reportGenerationSteps.length - 1));
      }, 1500);

      try {
        const response = await fetch(`/api/analyses/${analysisId}/generate-ai-report`, {
          method: "POST"
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(payload?.error ?? "Falha ao gerar relatorio IA.");
          if (showProgressModal) {
            setModalStatus("error");
            setActiveStep(reportGenerationSteps.length - 1);
          }
          window.clearInterval(progressInterval);
          return;
        }

        if (showProgressModal) {
          setActiveStep(reportGenerationSteps.length - 1);
          setModalStatus("success");
        }
        router.refresh();
        window.setTimeout(() => {
          setShowModal(false);
        }, 1200);
      } catch {
        setError("Falha de comunicacao ao gerar relatorio IA.");
        if (showProgressModal) {
          setModalStatus("error");
          setActiveStep(reportGenerationSteps.length - 1);
        }
      } finally {
        window.clearInterval(progressInterval);
      }
    });
  };

  return (
    <div className="space-y-2">
      {showModal ? (
        <AnalysisProgressModal
          open={showModal}
          title={
            modalStatus === "running"
              ? "Processando oportunidade com IA"
              : modalStatus === "success"
                ? "Relatorio pronto"
                : "Falha ao processar esta oportunidade"
          }
          subtitle="Atualizando relatorio desta oportunidade."
          steps={[...reportGenerationSteps]}
          activeStep={activeStep}
          status={modalStatus}
          progressPercent={Math.round(((activeStep + 1) / reportGenerationSteps.length) * 100)}
          errorMessage="Nao foi possivel concluir a analise agora. Tente novamente."
          successMessage="Analise concluida com sucesso. Abrindo relatorio..."
          onClose={() => setShowModal(false)}
          zIndexClassName="z-[90]"
        />
      ) : null}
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
