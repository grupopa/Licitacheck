import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock3,
  MinusCircle,
  ShieldAlert,
  type LucideIcon
} from "lucide-react";
import type { AnalysisStatus, ComplianceStatus, OverallRisk, SourceStatus } from "@prisma/client";

import { Badge } from "@/components/ui/badge";

type SupportedStatus = AnalysisStatus | ComplianceStatus | OverallRisk | SourceStatus;

const config: Record<
  SupportedStatus,
  {
    label: string;
    variant: "default" | "success" | "warning" | "destructive" | "outline" | "secondary";
    icon: LucideIcon;
  }
> = {
  OPEN: { label: "Em andamento", variant: "secondary", icon: Clock3 },
  PENDING_REVIEW: { label: "Revisão pendente", variant: "warning", icon: AlertTriangle },
  COMPLETED: { label: "Concluída", variant: "success", icon: CheckCircle2 },
  COMPLIANT: { label: "Conforme", variant: "success", icon: CheckCircle2 },
  PARTIALLY_COMPLIANT: { label: "Parcial", variant: "warning", icon: ShieldAlert },
  NON_COMPLIANT: { label: "Não conforme", variant: "destructive", icon: Ban },
  MANUAL_REVIEW: { label: "Revisão manual", variant: "outline", icon: AlertTriangle },
  LOW: { label: "Risco baixo", variant: "success", icon: CheckCircle2 },
  MEDIUM: { label: "Risco médio", variant: "warning", icon: AlertTriangle },
  HIGH: { label: "Risco alto", variant: "destructive", icon: ShieldAlert },
  CLEAR: { label: "Sem alertas", variant: "success", icon: CheckCircle2 },
  ALERT: { label: "Atenção", variant: "warning", icon: AlertTriangle },
  RESTRICTED: { label: "Restrição", variant: "destructive", icon: Ban },
  NOT_FOUND: { label: "Sem dados", variant: "outline", icon: MinusCircle }
};

export function StatusBadge({ status }: { status: SupportedStatus }) {
  const item = config[status];
  const Icon = item.icon;

  return (
    <Badge variant={item.variant} className="gap-1.5">
      <Icon className="h-3.5 w-3.5" />
      {item.label}
    </Badge>
  );
}
