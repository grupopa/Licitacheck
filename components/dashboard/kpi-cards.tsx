import { BarChart2, CheckCircle2, XCircle, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type KpiCardProps = {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  accent: "blue" | "green" | "red" | "slate";
  progress?: number;
};

const accentMap = {
  blue: {
    border: "border-l-[#2563EB]",
    iconBg: "bg-[#EFF6FF]",
    iconColor: "text-[#2563EB]",
    bar: "bg-[#2563EB]",
    barBg: "bg-[#EFF6FF]",
  },
  green: {
    border: "border-l-[#16A34A]",
    iconBg: "bg-[#F0FDF4]",
    iconColor: "text-[#16A34A]",
    bar: "bg-[#16A34A]",
    barBg: "bg-[#F0FDF4]",
  },
  red: {
    border: "border-l-[#DC2626]",
    iconBg: "bg-[#FEF2F2]",
    iconColor: "text-[#DC2626]",
    bar: "bg-[#DC2626]",
    barBg: "bg-[#FEF2F2]",
  },
  slate: {
    border: "border-l-[#64748B]",
    iconBg: "bg-[#F6F9FC]",
    iconColor: "text-[#64748B]",
    bar: "bg-[#94A3B8]",
    barBg: "bg-[#F1F5F9]",
  },
};

export function KpiCard({ title, value, subtitle, icon, accent, progress }: KpiCardProps) {
  const a = accentMap[accent];
  return (
    <div
      className={cn(
        "relative rounded-xl border border-[#E5E7EB] border-l-4 bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.05)] transition-shadow hover:shadow-[0_4px_16px_rgba(0,0,0,0.10)]",
        a.border
      )}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#64748B]">{title}</p>
          <p className="mt-2 text-3xl font-bold text-[#0A2540] tabular-nums">{value}</p>
          {subtitle && (
            <p className="mt-1 text-xs text-[#64748B]">{subtitle}</p>
          )}
        </div>
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", a.iconBg)}>
          <span className={cn("h-5 w-5", a.iconColor)}>{icon}</span>
        </div>
      </div>
      {progress !== undefined && (
        <div className="mt-4">
          <div className={cn("h-1.5 w-full rounded-full", a.barBg)}>
            <div
              className={cn("h-1.5 rounded-full transition-all", a.bar)}
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] text-[#64748B]">{progress}% do total</p>
        </div>
      )}
    </div>
  );
}

type KpiGridProps = {
  analisadas: number;
  participar: number;
  naoParticipar: number;
  emAnalise: number;
};

export function KpiGrid({ analisadas, participar, naoParticipar, emAnalise }: KpiGridProps) {
  const total = analisadas || 1;
  const pctParticipar = Math.round((participar / total) * 100);
  const pctNao = Math.round((naoParticipar / total) * 100);
  const pctAnalise = Math.round((emAnalise / total) * 100);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        title="Licitações Analisadas"
        value={analisadas}
        subtitle="Total acumulado"
        icon={<Search className="h-5 w-5" />}
        accent="blue"
      />
      <KpiCard
        title="Participar"
        value={participar}
        subtitle="Recomendadas para participar"
        icon={<CheckCircle2 className="h-5 w-5" />}
        accent="green"
        progress={pctParticipar}
      />
      <KpiCard
        title="Não Participar"
        value={naoParticipar}
        subtitle="Não recomendadas"
        icon={<XCircle className="h-5 w-5" />}
        accent="red"
        progress={pctNao}
      />
      <KpiCard
        title="Em Análise"
        value={emAnalise}
        subtitle="Aguardando decisão"
        icon={<BarChart2 className="h-5 w-5" />}
        accent="slate"
        progress={pctAnalise}
      />
    </div>
  );
}
