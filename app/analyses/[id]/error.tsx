"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

export default function AnalysisErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Analysis Error Boundary]", error);
  }, [error]);

  return (
    <div className="mx-auto mt-12 max-w-2xl rounded-2xl border border-red-500/20 bg-red-500/5 p-6 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10">
        <AlertTriangle className="h-6 w-6 text-red-500" />
      </div>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-red-500">Erro na análise</p>
      <h1 className="mt-3 text-2xl font-semibold">Não foi possível carregar esta análise.</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {error.digest && (
          <span className="block text-xs text-muted-foreground/70">
            ID: {error.digest}
          </span>
        )}
        Recarregue a página para tentar novamente.
      </p>
      <div className="mt-6 flex items-center justify-center gap-3">
        <Button onClick={reset} variant="outline">
          Tentar novamente
        </Button>
        <Link href="/analyses" className="rounded-lg border border-border px-4 py-2 text-sm font-medium">
          Ver todas as análises
        </Link>
      </div>
    </div>
  );
}
