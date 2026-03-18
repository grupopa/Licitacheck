"use client";

import { useEffect } from "react";

import { ErrorState } from "@/components/shared/error-state";

export default function GlobalError({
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
      title="Não foi possível carregar esta área."
      description="Tente novamente. Se o problema continuar, valide a configuração do ambiente e a conexão com o banco."
      details={
        process.env.NODE_ENV === "development"
          ? [error.message, error.digest].filter(Boolean).join("\n")
          : undefined
      }
      reset={reset}
    />
  );
}
