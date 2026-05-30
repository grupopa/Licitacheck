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
    className: "bg-blue-50 dark:bg-blue-950/30 text-[#2563EB] border-[#DBEAFE]",
    icon: Clock
  },
  PENDING_REVIEW: {
    label: "Revisão pendente",
    className: "bg-[#FFFBEB] text-amber-600 dark:text-amber-400 border-[#FDE68A]",
    icon: AlertTriangle
  },
  COMPLETED: {
    label: "Concluída",
    className: "bg-[#ECFDF3] text-[#166534] border-[#A7F3D0]",
    icon: CheckCircle2
  },
  COMPLIANT: {
    label: "Conforme",
    className: "bg-[#ECFDF3] text-[#166534] border-[#A7F3D0]",
    icon: CheckCircle2
  },
  PARTIALLY_COMPLIANT: {
    label: "Parcial",
    className: "bg-[#FFFBEB] text-amber-600 dark:text-amber-400 border-[#FDE68A]",
    icon: ShieldAlert
  },
  NON_COMPLIANT: {
    label: "Não conforme",
    className: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
    icon: Ban
  },
  MANUAL_REVIEW: {
    label: "Revisão manual",
    className: "bg-[#F5F7FA] text-muted-foreground border-border",
    icon: AlertTriangle
  },
  LOW: {
    label: "Boa oportunidade",
    className: "bg-[#ECFDF3] text-[#166534] border-[#A7F3D0]",
    icon: CheckCircle2
  },
  MEDIUM: {
    label: "Vale analisar",
    className: "bg-[#FFFBEB] text-amber-600 dark:text-amber-400 border-[#FDE68A]",
    icon: AlertTriangle
  },
  HIGH: {
    label: "Risco alto",
    className: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
    icon: ShieldAlert
  },
  CLEAR: {
    label: "Sem alertas",
    className: "bg-[#ECFDF3] text-[#166534] border-[#A7F3D0]",
    icon: CheckCircle2
  },
  ALERT: {
    label: "Vale analisar",
    className: "bg-[#FFFBEB] text-amber-600 dark:text-amber-400 border-[#FDE68A]",
    icon: AlertTriangle
  },
  RESTRICTED: {
    label: "Risco alto",
    className: "bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]",
    icon: Ban
  },
  NOT_FOUND: {
    label: "Sem dados",
    className: "bg-[#F5F7FA] text-[#98A2B3] border-border",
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
