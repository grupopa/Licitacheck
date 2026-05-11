"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";

export function ErrorState({
  title,
  description,
  reset,
  details
}: {
  title: string;
  description: string;
  reset: () => void;
  details?: string;
}) {
  return (
    <div className="surface mx-auto max-w-2xl overflow-hidden p-8 text-center">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[24px] border border-destructive/15 bg-destructive/5">
        <AlertTriangle className="h-7 w-7 text-destructive" />
      </div>
      <p className="mt-5 text-xs font-semibold uppercase tracking-[0.22em] text-destructive">
        Erro na aplicação
      </p>
      <h1 className="mt-3 text-3xl font-semibold">{title}</h1>
      <p className="mt-3 text-sm leading-6 text-muted-foreground">{description}</p>
      {details ? (
        <pre className="mt-4 overflow-x-auto rounded-[24px] border border-border/70 bg-secondary/45 px-4 py-3 text-left text-xs text-muted-foreground">
          {details}
        </pre>
      ) : null}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <Button type="button" onClick={reset}>
          Tentar novamente
        </Button>
        <Button type="button" variant="outline" asChild>
          <Link href="/dashboard">Voltar para o Início</Link>
        </Button>
      </div>
    </div>
  );
}
