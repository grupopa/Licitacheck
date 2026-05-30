"use client";

import { useState } from "react";
import { toast } from "sonner";

import {
  resolveRadarAnalysisPipelineStatus,
  type RadarAnalysisPipelineStatus
} from "@/lib/radar-analysis";

import type { OpportunityScoreFeedbackAction } from "@/src/lib/opportunities/scoring";

import type { AnalysisPipelineState, ImportExperienceStage, RadarOpportunity } from "./radar-types";
import { formatRadarEditalReference, formatStartAnalysisError, pause } from "./radar-utils";

type AnalysisStartResponse = {
  editalId: string;
  analysisId: string | null;
  status?: string;
  pipelineStatus?: RadarAnalysisPipelineStatus;
  message?: string;
};

export function useRadarImport(options: {
  recordScoreFeedback: (
    item: RadarOpportunity,
    action: OpportunityScoreFeedbackAction,
    reason?: string | null
  ) => void;
}) {
  const [importError, setImportError] = useState<string | null>(null);
  const [importingControls, setImportingControls] = useState<Record<string, true>>({});
  const [analysisPipelineState, setAnalysisPipelineState] = useState<
    Record<string, AnalysisPipelineState>
  >({});
  const [importExperience, setImportExperience] = useState<{
    control: string;
    title: string;
    stage: ImportExperienceStage;
  } | null>(null);

  function handleImport(item: RadarOpportunity, importOptions?: { reanalyze?: boolean }) {
    const control = item.numeroControlePncp;
    if (importingControls[control]) {
      return;
    }

    options.recordScoreFeedback(
      item,
      "ANALYZE_CLICKED",
      importOptions?.reanalyze ? "Reanálise solicitada pelo card" : "Análise completa solicitada pelo card"
    );
    setImportError(null);
    setImportExperience({
      control,
      title: formatRadarEditalReference(item),
      stage: "importing"
    });
    setImportingControls((current) => ({
      ...current,
      [control]: true
    }));

    (async () => {
      try {
        const result = await fetch("/api/analysis/start", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            editalId: control,
            reanalyze: Boolean(importOptions?.reanalyze)
          })
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as
            | { error?: string; details?: unknown }
            | null;
          const message = formatStartAnalysisError(payload);
          setImportError(message);
          toast.success(message);
          setImportExperience((current) =>
            current?.control === control ? { ...current, stage: "error" } : current
          );
          window.setTimeout(() => {
            setImportExperience((current) => (current?.control === control ? null : current));
          }, 1700);
          return;
        }

        const payload = (await result.json()) as AnalysisStartResponse;
        const pipelineStatus = resolveRadarAnalysisPipelineStatus(payload);
        setAnalysisPipelineState((current) => ({
          ...current,
          [control]: {
            status: pipelineStatus,
            analysisId: payload.analysisId
          }
        }));
        setImportExperience((current) =>
          current?.control === control ? { ...current, stage: "success" } : current
        );
        toast.success(payload.message ?? "Edital enviado para análise");
        await pause(240);
        window.setTimeout(() => {
          setImportExperience((current) => (current?.control === control ? null : current));
        }, 900);
      } catch {
        const message = "Falha de comunicação ao enviar edital para análise.";
        setImportError(message);
        toast.success(message);
        setImportExperience((current) =>
          current?.control === control ? { ...current, stage: "error" } : current
        );
        window.setTimeout(() => {
          setImportExperience((current) => (current?.control === control ? null : current));
        }, 1700);
      } finally {
        setImportingControls((current) => {
          if (!current[control]) {
            return current;
          }

          const next = { ...current };
          delete next[control];
          return next;
        });
      }
    })();
  }

  return {
    importError,
    setImportError,
    importingControls,
    analysisPipelineState,
    setAnalysisPipelineState,
    importExperience,
    setImportExperience,
    handleImport
  };
}
