import type { AnalysisStatus, ComplianceStatus, OverallRisk, SourceStatus } from "@prisma/client";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  MinusCircle,
  ShieldAlert,
  type LucideIcon
} from "lucide-react";

type SupportedStatus = AnalysisStatus | ComplianceStatus | OverallRisk | SourceStatus;

const config: Record<
  SupportedStatus,
  {
    label: string;
    className: string;
    icon: LucideIcon;
  }
> = {
  OPEN: {
    label: "Em andamento",
    className: "bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800",
    icon: Clock
  },
  PENDING_REVIEW: {
    label: "Revisão pendente",
    className: "bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800",
    icon: AlertTriangle
  },
  COMPLETED: {
    label: "Concluída",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800",
    icon: CheckCircle2
  },
  COMPLIANT: {
    label: "Conforme",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800",
    icon: CheckCircle2
  },
  PARTIALLY_COMPLIANT: {
    label: "Parcial",
    className: "bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800",
    icon: ShieldAlert
  },
  NON_COMPLIANT: {
    label: "Não conforme",
    className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800",
    icon: Ban
  },
  MANUAL_REVIEW: {
    label: "Revisão manual",
    className: "bg-secondary text-muted-foreground border-border",
    icon: AlertTriangle
  },
  LOW: {
    label: "Boa oportunidade",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800",
    icon: CheckCircle2
  },
  MEDIUM: {
    label: "Vale analisar",
    className: "bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800",
    icon: AlertTriangle
  },
  HIGH: {
    label: "Risco alto",
    className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800",
    icon: ShieldAlert
  },
  CLEAR: {
    label: "Sem alertas",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800",
    icon: CheckCircle2
  },
  ALERT: {
    label: "Vale analisar",
    className: "bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800",
    icon: AlertTriangle
  },
  RESTRICTED: {
    label: "Risco alto",
    className: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800",
    icon: Ban
  },
  NOT_FOUND: {
    label: "Sem dados",
    className: "bg-secondary text-muted-foreground border-border",
    icon: MinusCircle
  }
};

export function StatusBadge({ status }: { status: SupportedStatus }) {
  const item = config[status];
  const Icon = item.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${item.className}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {item.label}
    </span>
  );
}
