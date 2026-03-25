import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  MinusCircle,
  ShieldAlert,
  type LucideIcon
} from "lucide-react";
import type { AnalysisStatus, ComplianceStatus, OverallRisk, SourceStatus } from "@prisma/client";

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
    className: "bg-[#EFF6FF] text-[#2563EB] border-[#DBEAFE]", 
    icon: Clock 
  },
  PENDING_REVIEW: { 
    label: "Revisão pendente", 
    className: "bg-[#FEF3C7] text-[#D97706] border-[#FDE68A]", 
    icon: AlertTriangle 
  },
  COMPLETED: { 
    label: "Concluída", 
    className: "bg-[#D1FAE5] text-[#16A34A] border-[#A7F3D0]", 
    icon: CheckCircle2 
  },
  COMPLIANT: { 
    label: "Conforme", 
    className: "bg-[#D1FAE5] text-[#16A34A] border-[#A7F3D0]", 
    icon: CheckCircle2 
  },
  PARTIALLY_COMPLIANT: { 
    label: "Parcial", 
    className: "bg-[#FEF3C7] text-[#D97706] border-[#FDE68A]", 
    icon: ShieldAlert 
  },
  NON_COMPLIANT: { 
    label: "Não conforme", 
    className: "bg-[#FEE2E2] text-[#DC2626] border-[#FECACA]", 
    icon: Ban 
  },
  MANUAL_REVIEW: { 
    label: "Revisão manual", 
    className: "bg-[#F5F7FA] text-[#475467] border-[#E5E7EB]", 
    icon: AlertTriangle 
  },
  LOW: { 
    label: "Risco baixo", 
    className: "bg-[#D1FAE5] text-[#16A34A] border-[#A7F3D0]", 
    icon: CheckCircle2 
  },
  MEDIUM: { 
    label: "Risco médio", 
    className: "bg-[#FEF3C7] text-[#D97706] border-[#FDE68A]", 
    icon: AlertTriangle 
  },
  HIGH: { 
    label: "Risco alto", 
    className: "bg-[#FEE2E2] text-[#DC2626] border-[#FECACA]", 
    icon: ShieldAlert 
  },
  CLEAR: { 
    label: "Sem alertas", 
    className: "bg-[#D1FAE5] text-[#16A34A] border-[#A7F3D0]", 
    icon: CheckCircle2 
  },
  ALERT: { 
    label: "Atenção", 
    className: "bg-[#FEF3C7] text-[#D97706] border-[#FDE68A]", 
    icon: AlertTriangle 
  },
  RESTRICTED: { 
    label: "Restrição", 
    className: "bg-[#FEE2E2] text-[#DC2626] border-[#FECACA]", 
    icon: Ban 
  },
  NOT_FOUND: { 
    label: "Sem dados", 
    className: "bg-[#F5F7FA] text-[#9CA3AF] border-[#E5E7EB]", 
    icon: MinusCircle 
  }
};

export function StatusBadge({ status }: { status: SupportedStatus }) {
  const item = config[status];
  const Icon = item.icon;
  
  return (
    <div className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${item.className}`}>
      <Icon className="h-3.5 w-3.5" />
      {item.label}
    </div>
  );
}
