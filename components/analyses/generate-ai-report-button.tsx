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
  "Importando licitacao para o pipeline",
  "Consolidando metadados e documentos",
  "Gerando análise com IA",
  "Finalizando e abrindo relatório"
] as const;

function toFriendlyAiError(rawMessage?: string | null) {
  if (!rawMessage?.trim()) {
    return "Nao foi possivel gerar o relatorio com IA agora. Tente novamente em instantes.";
  }

  const normalized = rawMessage.toLowerCase();
  if (
    normalized.includes("ai_report_unavailable") ||
    normalized.includes("timeout") ||
    normalized.includes("provedor") ||
    normalized.includes("verifique chave") ||
    normalized.includes("limite")
  ) {
    return "A IA ficou temporariamente indisponivel. Tentamos novamente em seguida ou use o relatorio em modo de contingencia.";
  }

  return rawMessage;
}

export function GenerateAiReportButton({
  analysisId,
  idleLabel = "Gerar relatório IA",
  pendingLabel = "Gerando relatório IA...",
  className,
  errorClassName,
  showProgressModal = true,
  ...buttonProps
}: GenerateAiReportButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [modalStatus, setModalStatus] = useState<"running" | "success" | "error">("running");

  const generate = () => {
    startTransition(async () => {
      setError(null);
      setNotice(null);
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
          setError(toFriendlyAiError(payload?.error));
          if (showProgressModal) {
            setModalStatus("error");
            setActiveStep(reportGenerationSteps.length - 1);
          }
          window.clearInterval(progressInterval);
          return;
        }

        const payload = (await response.json().catch(() => null)) as
          | { warning?: string; degraded?: boolean }
          | null;
        if (payload?.degraded && payload.warning) {
          setNotice(payload.warning);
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
        setError("Falha de comunicação ao gerar relatório IA.");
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
              ? "Processando licitacao com IA"
              : modalStatus === "success"
                ? "Relatório pronto"
                : "Falha ao processar esta licitacao"
          }
          subtitle="Atualizando relatório desta licitacao."
          steps={[...reportGenerationSteps]}
          activeStep={activeStep}
          status={modalStatus}
          progressPercent={Math.round(((activeStep + 1) / reportGenerationSteps.length) * 100)}
          errorMessage="Não foi possível concluir a análise agora. Tente novamente."
          successMessage="Análise concluída com sucesso. Abrindo relatório..."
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
      {notice ? <p className="text-xs text-amber-700">{notice}</p> : null}
    </div>
  );
}
