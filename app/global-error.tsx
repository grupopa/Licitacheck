"use client";

import { useEffect } from "react";

import { ErrorState } from "@/components/shared/error-state";

export default function GlobalErrorBoundary({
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
    <html lang="pt-BR">
      <body className="min-h-screen bg-neutral-50 px-6 py-10">
        <ErrorState
          title="A aplicação encontrou uma falha inesperada."
          description="Recarregue a página ou revise a configuração do ambiente se o problema persistir."
          details={
            process.env.NODE_ENV === "development"
              ? [error.message, error.digest].filter(Boolean).join("\n")
              : undefined
          }
          reset={reset}
        />
      </body>
    </html>
  );
}
