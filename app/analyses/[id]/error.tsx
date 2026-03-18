"use client";

import { useEffect } from "react";

import { ErrorState } from "@/components/shared/error-state";

export default function AnalysisSegmentError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <ErrorState
      title="Não foi possível carregar esta análise."
      description="A página do caso encontrou uma falha inesperada durante o processamento dos dados."
      details={
        process.env.NODE_ENV === "development"
          ? [error.message, error.digest].filter(Boolean).join("\n")
          : undefined
      }
      reset={reset}
    />
  );
}
