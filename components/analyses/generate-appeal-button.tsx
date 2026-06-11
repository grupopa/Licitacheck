"use client";

/**
 * GenerateAppealButton
 *
 * Botão que dispara a análise de recurso administrativo via AI Lab.
 * Exibe loading, resultado e erros inline.
 */

import { useState } from "react";
import { FileText, Loader2, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";

interface GenerateAppealButtonProps {
  analysisId: string;
  hasDocuments: boolean;
  hasEdital: boolean;
}

export function GenerateAppealButton({
  analysisId,
  hasDocuments,
  hasEdital,
}: GenerateAppealButtonProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    decision?: string;
    decisionLabel?: string;
    irregularidades?: number;
    hasMinuta?: boolean;
    error?: string;
  } | null>(null);
  const router = useRouter();

  const disabled = !hasDocuments || !hasEdital;

  async function handleClick() {
    setLoading(true);
    setResult(null);

    try {
      const response = await fetch(`/api/analyses/${analysisId}/generate-appeal`, {
        method: "POST",
      });

      const data = await response.json();

      if (!response.ok) {
        setResult({ ok: false, error: data.error ?? "Erro ao gerar análise de recurso." });
        return;
      }

      setResult({
        ok: true,
        decision: data.decision,
        decisionLabel: data.decisionLabel,
        irregularidades: data.irregularidades,
        hasMinuta: data.hasMinuta,
      });

      router.refresh();
    } catch {
      setResult({ ok: false, error: "Erro de conexão. Tente novamente." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button
        onClick={handleClick}
        disabled={loading || disabled}
        className="w-full gap-2 bg-blue-700 dark:bg-blue-600 text-foreground hover:bg-[bg-blue-800 dark:bg-blue-900]"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Analisando documentos...
          </>
        ) : (
          <>
            <FileText className="h-4 w-4" />
            Gerar análise de recurso
          </>
        )}
      </Button>

      {disabled && (
        <p className="text-xs text-muted-foreground">
          {!hasEdital
            ? "Faça upload do edital para habilitar a análise de recurso."
            : "Faça upload dos documentos de habilitação do concorrente para habilitar."}
        </p>
      )}

      {result && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            result.ok
              ? "border-[bg-green-200 dark:bg-green-400/10] bg-[bg-green-50 dark:bg-green-400/10] text-[text-green-700 dark:text-green-300]"
              : "border-[border-red-200 dark:border-red-400/25] bg-[bg-red-50 dark:bg-red-400/10] text-[text-red-800 dark:text-red-200]"
          }`}
        >
          {result.ok ? (
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">
                  {result.decisionLabel ??
                    (result.decision === "RECURSO_VIAVEL"
                      ? "Recurso viável"
                      : result.decision === "RECURSO_IMPROVAVEL"
                        ? "Recurso improvável"
                        : "Consultar advogado")}
                </p>
                <p className="mt-0.5">
                  {result.irregularidades ?? 0} irregularidade(s) encontrada(s).
                  {result.hasMinuta ? " Minuta de recurso gerada." : ""}
                </p>
                <p className="mt-1 text-xs opacity-80">
                  Veja os detalhes na análise.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{result.error}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
