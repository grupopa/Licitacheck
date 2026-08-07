"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { FEEDBACK_OPTIONS, type FeedbackResult } from "@/lib/opportunity-pipeline-helpers";
import type { OpportunityPipelineStage } from "@/lib/opportunity-pipeline";

export function FeedbackModal({
  itemName,
  onDone,
  onSkip
}: {
  analysisId: string;
  targetStage: OpportunityPipelineStage;
  itemName: string;
  onDone: (result: FeedbackResult, reason: string | null) => void;
  onSkip: () => void;
}) {
  const [selected, setSelected] = useState<FeedbackResult | null>(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    onDone(selected, reason.trim() || null);
  };

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onSkip();
    },
    [onSkip]
  );

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Registrar resultado da licitação"
        className="w-full max-w-md overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-neutral-200 px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              Finalizar licitação
            </p>
            <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-neutral-900">
              {itemName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Fechar"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-neutral-200 text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          <p className="text-sm text-neutral-500">Qual foi o resultado desta licitação?</p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {FEEDBACK_OPTIONS.map((option) => (
              <button
                key={option.result}
                type="button"
                onClick={() => setSelected(option.result)}
                className={cn(
                  "flex flex-col rounded-xl border px-3 py-3 text-left transition-colors",
                  selected === option.result
                    ? option.activeClass
                    : `${option.accent} bg-neutral-50 text-neutral-500 hover:bg-neutral-50`
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {selected === option.result ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <span className="h-4 w-4 shrink-0 rounded-full border border-current opacity-40" />
                  )}
                  {option.label}
                </span>
                <span className="mt-1 pl-[22px] text-xs leading-4 opacity-70">
                  {option.description}
                </span>
              </button>
            ))}
          </div>

          {selected && selected !== "NAO_PARTICIPOU" ? (
            <div className="mt-3">
              <label className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                Observação (opcional)
              </label>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                rows={2}
                placeholder="Ex: Perdemos por preço, exigência técnica impediu participação..."
                className="mt-1.5 w-full resize-none rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs text-neutral-900 outline-none placeholder:text-slate-600 focus:border-primary"
              />
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-2 border-t border-neutral-200 px-5 py-4">
          <Button
            type="button"
            disabled={!selected || submitting}
            onClick={handleSubmit}
            className="h-10 flex-1 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Registrar resultado
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onSkip}
            className="h-10 rounded-xl border-neutral-200 bg-neutral-50 text-sm font-semibold text-neutral-500 hover:bg-neutral-100/60"
          >
            Pular
          </Button>
        </div>
      </div>
    </div>
  );
}
