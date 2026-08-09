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

import { Badge, type BadgeProps } from "@/components/ui/badge";

type SupportedStatus = AnalysisStatus | ComplianceStatus | OverallRisk | SourceStatus;
type BadgeVariant = NonNullable<BadgeProps["variant"]>;

type StatusConfig = {
  label: string;
  variant: BadgeVariant;
  icon: LucideIcon;
};

const config: Record<SupportedStatus, StatusConfig> = {
  OPEN: {
    label: "Em andamento",
    variant: "info",
    icon: Clock
  },
  PENDING_REVIEW: {
    label: "Revisão pendente",
    variant: "warning",
    icon: AlertTriangle
  },
  COMPLETED: {
    label: "Concluída",
    variant: "success",
    icon: CheckCircle2
  },
  COMPLIANT: {
    label: "Conforme",
    variant: "success",
    icon: CheckCircle2
  },
  PARTIALLY_COMPLIANT: {
    label: "Parcial",
    variant: "warning",
    icon: ShieldAlert
  },
  NON_COMPLIANT: {
    label: "Não conforme",
    variant: "destructive",
    icon: Ban
  },
  MANUAL_REVIEW: {
    label: "Revisão manual",
    variant: "neutral",
    icon: AlertTriangle
  },
  LOW: {
    label: "Boa oportunidade",
    variant: "success",
    icon: CheckCircle2
  },
  MEDIUM: {
    label: "Vale analisar",
    variant: "warning",
    icon: AlertTriangle
  },
  HIGH: {
    label: "Risco alto",
    variant: "destructive",
    icon: ShieldAlert
  },
  CLEAR: {
    label: "Sem alertas",
    variant: "success",
    icon: CheckCircle2
  },
  ALERT: {
    label: "Vale analisar",
    variant: "warning",
    icon: AlertTriangle
  },
  RESTRICTED: {
    label: "Risco alto",
    variant: "destructive",
    icon: Ban
  },
  NOT_FOUND: {
    label: "Sem dados",
    variant: "neutral",
    icon: MinusCircle
  }
};

export function StatusBadge({ status }: { status: SupportedStatus }) {
  const { icon: Icon, label, variant } = config[status];

  return (
    <Badge variant={variant}>
      <Icon aria-hidden className="h-3.5 w-3.5" />
      {label}
    </Badge>
  );
}
