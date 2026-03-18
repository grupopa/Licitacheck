"use client";

import { useEffect } from "react";

import { ErrorState } from "@/components/shared/error-state";

export default function ReportsError({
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
      title="Não foi possível carregar os relatórios."
      description="Verifique a configuração da base e tente novamente para consultar os relatórios disponíveis."
      details={
        process.env.NODE_ENV === "development"
          ? [error.message, error.digest].filter(Boolean).join("\n")
          : undefined
      }
      reset={reset}
    />
  );
}
