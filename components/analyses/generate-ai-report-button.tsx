"use client";

import { useEffect, useState, useTransition } from "react";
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
  autoTrigger?: boolean;
} & Omit<ButtonProps, "children" | "onClick">;

const reportGenerationSteps = [
  "Abrindo a licitação no painel",
  "Organizando documentos e dados",
  "Identificando pontos importantes",
  "Preparando a análise"
] as const;
const reportGenerationTimeoutMs = 310_000;

function toFriendlyAiError(rawMessage?: string | null) {
  if (!rawMessage?.trim()) {
    return "Não foi possível preparar a análise agora. Tente novamente em instantes.";
  }

  const normalized = rawMessage.toLowerCase();
  if (
    normalized.includes("ai_report_unavailable") ||
    normalized.includes("timeout") ||
    normalized.includes("provedor") ||
    normalized.includes("verifique chave") ||
    normalized.includes("limite")
  ) {
    return "O serviço ficou temporariamente indisponível. Tente novamente em instantes.";
  }

  return rawMessage;
}

export function GenerateAiReportButton({
  analysisId,
  idleLabel = "Atualizar análise",
  pendingLabel = "Atualizando análise...",
  className,
  errorClassName,
  showProgressModal = true,
  autoTrigger = false,
  ...buttonProps
}: GenerateAiReportButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDegraded, setIsDegraded] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [modalStatus, setModalStatus] = useState<"running" | "success" | "error">("running");

  const generate = () => {
    startTransition(async () => {
      setError(null);
      setNotice(null);
      setIsDegraded(false);
      if (showProgressModal) {
        setShowModal(true);
        setActiveStep(0);
        setModalStatus("running");
      }

      const progressInterval = window.setInterval(() => {
        setActiveStep((current) => Math.min(current + 1, reportGenerationSteps.length - 1));
      }, 1500);

      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => {
          controller.abort();
        }, reportGenerationTimeoutMs);

        let response: Response;
        try {
          response = await fetch(`/api/analyses/${analysisId}/generate-ai-report`, {
            method: "POST",
            signal: controller.signal
          });
        } finally {
          window.clearTimeout(timeout);
        }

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
          setIsDegraded(true);
          setNotice(payload.warning);
          if (showProgressModal) {
            setActiveStep(reportGenerationSteps.length - 1);
            setModalStatus("success");
          }
          router.refresh();
          window.setTimeout(() => {
            setShowModal(false);
          }, 1800);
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
      } catch (fetchError) {
        setError(
          fetchError instanceof DOMException && fetchError.name === "AbortError"
            ? "A análise demorou mais que o esperado. Você pode tentar novamente."
            : "Falha de comunicação ao atualizar a análise."
        );
        if (showProgressModal) {
          setModalStatus("error");
          setActiveStep(reportGenerationSteps.length - 1);
        }
      } finally {
        window.clearInterval(progressInterval);
      }
    });
  };

  useEffect(() => {
    if (autoTrigger) {
      generate();
    }
    // autoTrigger is intentionally read only on mount — value changes must not re-fire
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let modalTitle = "Analisando o edital...";
  if (modalStatus === "success") modalTitle = "Análise pronta";
  else if (modalStatus === "error") modalTitle = isDegraded ? "IA não disponível neste momento" : "Falha ao analisar esta licitação";

  const modalErrorMessage = isDegraded
    ? (notice ?? "O AI Lab não está configurado. Configure AI_LAB_ENABLED e AI_LAB_API_KEY no Railway.")
    : (error ?? "Não foi possível concluir a análise agora. Tente novamente.");

  return (
    <div className="space-y-2">
      {showModal ? (
        <AnalysisProgressModal
          open={showModal}
          title={modalTitle}
          subtitle="Atualizando a leitura desta licitação."
          steps={[...reportGenerationSteps]}
          activeStep={activeStep}
          status={modalStatus}
          progressPercent={Math.round(((activeStep + 1) / reportGenerationSteps.length) * 100)}
          errorMessage={modalErrorMessage}
          successMessage={
            isDegraded
              ? "Relatório de contingência gerado com os dados disponíveis."
              : "Análise concluída. Abrindo a tela..."
          }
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
      {error && !isDegraded ? <p className={cn("text-xs text-destructive", errorClassName)}>{error}</p> : null}
      {notice ? (
        <p
          className={cn(
            "rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm leading-6 text-amber-900 shadow-sm",
            "dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-100",
            errorClassName
          )}
        >
          {notice}
        </p>
      ) : null}
    </div>
  );
}
