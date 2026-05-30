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
    <section className="rounded-2xl border border-border bg-white p-4 dark:border-border dark:bg-[#0F172A]">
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
    <section className="space-y-3 rounded-2xl border border-border bg-white p-4 dark:border-border dark:bg-[#0F172A]">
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

      <div className="rounded-xl border border-border bg-background px-3 py-3 dark:border-border dark:bg-[#111C31]">
        <p className="text-sm font-semibold text-foreground dark:text-[#E2E8F0]">
          {readiness.okCount} de {readiness.requiredCount} itens parecem em ordem.
        </p>
        <p className="mt-1 text-xs leading-5 text-muted-foreground dark:text-[#94A3B8]">
          Antes da disputa, confira validade e exigências específicas do edital.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <MiniLine
          icon={CheckCircle2}
          label="OK"
          value={String(readiness.okCount)}
          tone="text-[#166534]"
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
          tone="text-[#B91C1C]"
        />
        <MiniLine
          icon={AlertTriangle}
          label="Conferir"
          value={String(readiness.missingCount)}
          tone="text-[#B91C1C]"
        />
      </div>

      {readiness.missingCategories.length > 0 ? (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#B91C1C]">
            Vale conferir
          </p>
          <p className="mt-1 text-sm text-[#991B1B]">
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
