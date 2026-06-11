import { AlertTriangle, CheckCircle2, Clock3, ShieldAlert } from "lucide-react";

import { RiskIndicator } from "@/components/workspace/ops-components";
import type { QualificationReadinessSummary } from "@/server/services/compliance/qualification-readiness-service";

function resolveRiskLevel(level: QualificationReadinessSummary["level"]) {
  if (level === "OK") {
    return "LOW" as const;
  }

  if (level === "CRITICO") {
    return "HIGH" as const;
  }

  return "MEDIUM" as const;
}

export function QualificationReadinessCard({
  readiness
}: {
  readiness: QualificationReadinessSummary | null;
}) {
  if (!readiness) {
    return (
    <section className="rounded-2xl border border-border bg-white p-4 dark:border-border dark:bg-slate-900">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Documentos
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          Envie os documentos para facilitar a conferência antes da disputa.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-white p-4 dark:border-border dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Documentos
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Um lembrete simples para revisar a pasta antes de entrar.
          </p>
        </div>
        <RiskIndicator
          level={resolveRiskLevel(readiness.level)}
          label={
            readiness.level === "OK"
              ? "Pasta em boa forma"
              : readiness.level === "CRITICO"
                ? "Confira com atenção"
                : "Vale revisar"
          }
        />
      </div>

      <div className="rounded-xl border border-border bg-background px-3 py-3 dark:border-border dark:bg-slate-900">
        <p className="text-sm font-semibold text-foreground dark:text-slate-200">
          {readiness.okCount} de {readiness.requiredCount} itens parecem em ordem.
        </p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground dark:text-slate-400">
          Antes da disputa, confira validade e exigências específicas do edital.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <MiniLine
          icon={CheckCircle2}
          label="OK"
          value={String(readiness.okCount)}
          tone="text-green-700 dark:text-green-300"
        />
        <MiniLine
          icon={Clock3}
          label="Atenção"
          value={String(readiness.attentionCount)}
          tone="text-amber-700 dark:text-amber-300"
        />
        <MiniLine
          icon={ShieldAlert}
          label="Vencimento"
          value={String(readiness.expiredCount)}
          tone="text-red-700 dark:text-red-300"
        />
        <MiniLine
          icon={AlertTriangle}
          label="Conferir"
          value={String(readiness.missingCount)}
          tone="text-red-700 dark:text-red-300"
        />
      </div>

      {readiness.missingCategories.length > 0 ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 dark:border-red-400/25 dark:bg-red-400/10">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-red-700 dark:text-red-300">
            Vale conferir
          </p>
          <p className="mt-1 text-sm text-red-800 dark:text-red-200">
            {readiness.missingCategories.slice(0, 3).join(", ")}
            {readiness.missingCategories.length > 3 ? "..." : ""}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function MiniLine({
  icon: Icon,
  label,
  value,
  tone
}: {
  icon: typeof CheckCircle2;
  label: string;
  value: string;
  tone: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-background px-3 py-2">
      <div className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] ${tone}`}>
        <Icon className="h-3.5 w-3.5" />
        {label}
      </div>
      <p className="mt-1 text-lg font-semibold text-foreground">{value}</p>
    </div>
  );
}
