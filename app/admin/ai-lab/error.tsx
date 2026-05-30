"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function AdminAiLabError({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[admin/ai-lab] error:", error);
  }, [error]);

  return (
    <section className="admin-page">
      <div className="admin-header-panel">
        <p className="panel-label">Inteligência Artificial</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">AI Lab</h1>
      </div>
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
          <AlertTriangle className="h-8 w-8 text-rose-500" />
          <div>
            <p className="text-sm font-semibold text-rose-800">Falha ao carregar o painel AI Lab</p>
            <p className="mt-1 text-xs text-rose-600">
              Pode ser uma instabilidade temporária. Tente novamente ou verifique os logs do Railway.
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-2 border-rose-200 text-rose-700 hover:bg-rose-100"
            onClick={reset}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tentar novamente
          </Button>
        </div>
      </div>
    </section>
  );
}
