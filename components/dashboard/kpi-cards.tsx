import { TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

type KpiCardProps = {
  title: string;
  value: string | number;
  growth?: string;
  growthPositive?: boolean;
  accent?: "blue" | "green" | "red" | "default";
};

export function KpiCard({
  title,
  value,
  growth,
  growthPositive = true,
  accent = "default"
}: KpiCardProps) {
  const accentColors = {
    blue: "bg-[#EFF6FF] text-[#2563EB]",
    green: "bg-[#F0FDF4] text-[#16A34A]",
    red: "bg-[#FEF2F2] text-[#DC2626]",
    default: "bg-[#F6F9FC] text-[#64748B]"
  };

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-5 shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
      <p className="text-sm font-medium text-[#64748B]">{title}</p>
      <p className="mt-2 text-3xl font-semibold text-[#0A2540]">{value}</p>
      {growth && (
        <div className="mt-2 flex items-center gap-1">
          <TrendingUp
            className={cn(
              "h-3.5 w-3.5",
              growthPositive ? "text-[#16A34A]" : "text-[#DC2626]"
            )}
          />
          <span
            className={cn(
              "text-xs font-medium",
              growthPositive ? "text-[#16A34A]" : "text-[#DC2626]"
            )}
          >
            {growth}
          </span>
        </div>
      )}
    </div>
  );
}

type KpiGridProps = {
  analisadas: number;
  oportunidades: number;
  participar: number;
  naoParticipar: number;
};

export function KpiGrid({
  analisadas,
  oportunidades,
  participar,
  naoParticipar
}: KpiGridProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        title="Licitações Analisadas"
        value={analisadas}
        growth="+12% este mês"
        growthPositive
        accent="blue"
      />
      <KpiCard
        title="Oportunidades"
        value={oportunidades}
        growth="+8% esta semana"
        growthPositive
        accent="default"
      />
      <KpiCard
        title="Vale a pena"
        value={participar}
        growth="+5% este mês"
        growthPositive
        accent="green"
      />
      <KpiCard
        title="Deixa passar"
        value={naoParticipar}
        growth="-3% este mês"
        growthPositive={false}
        accent="red"
      />
    </div>
  );
}
