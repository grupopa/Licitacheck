import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

type RecommendationBadge = "PARTICIPAR" | "NAO_PARTICIPAR" | "EM_ANALISE";

type RecommendationItem = {
  id: string;
  badge: RecommendationBadge;
  title: string;
  agency: string;
  location: string;
  value: string;
};

function Badge({ type }: { type: RecommendationBadge }) {
  if (type === "PARTICIPAR") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-2.5 py-0.5 text-[10px] font-semibold text-[#16A34A]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" />
        Participar
      </span>
    );
  }
  if (type === "NAO_PARTICIPAR") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF2F2] px-2.5 py-0.5 text-[10px] font-semibold text-[#DC2626]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#DC2626]" />
        Não Participar
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[10px] font-semibold text-[#64748B]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#94A3B8]" />
      Em Análise
    </span>
  );
}

function AgencyAvatar({ name }: { name: string }) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EFF6FF] text-[11px] font-bold text-[#2563EB]">
      {initials || "?"}
    </div>
  );
}

export function RecommendationList({ items }: { items: RecommendationItem[] }) {
  return (
    <div className="flex h-full flex-col rounded-xl border border-[#E5E7EB] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4">
        <div>
          <h3 className="text-sm font-semibold text-[#0A2540]">Últimas Recomendações</h3>
          <p className="mt-0.5 text-xs text-[#64748B]">Análises mais recentes</p>
        </div>
        <span className="rounded-full bg-[#F6F9FC] px-2.5 py-0.5 text-xs font-semibold text-[#64748B]">
          {items.length}
        </span>
      </div>

      {/* List */}
      <div className="flex-1 divide-y divide-[#F3F4F6] overflow-y-auto">
        {items.length === 0 && (
          <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#F6F9FC]">
              <span className="text-2xl">📋</span>
            </div>
            <p className="text-sm font-medium text-[#0A2540]">Nenhuma recomendação</p>
            <p className="mt-1 text-xs text-[#64748B]">As análises aparecerão aqui.</p>
          </div>
        )}
        {items.map((item, idx) => (
          <Link
            key={item.id}
            href={`/opportunities/${item.id}`}
            className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-[#F6F9FC]"
          >
            {/* Index */}
            <span className="w-5 shrink-0 text-center text-xs font-semibold text-[#CBD5E1]">
              {String(idx + 1).padStart(2, "0")}
            </span>

            {/* Avatar */}
            <AgencyAvatar name={item.agency} />

            {/* Content */}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-semibold text-[#0A2540]">{item.title}</p>
              </div>
              <p className="mt-0.5 truncate text-xs text-[#64748B]">
                {item.agency}
                {item.location && item.location !== "—" ? ` · ${item.location}` : ""}
              </p>
            </div>

            {/* Right */}
            <div className="flex shrink-0 flex-col items-end gap-1">
              <Badge type={item.badge} />
              {item.value !== "—" && (
                <p className="text-xs font-semibold text-[#0A2540]">{item.value}</p>
              )}
            </div>

            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#CBD5E1]" />
          </Link>
        ))}
      </div>
    </div>
  );
}

export type { RecommendationItem, RecommendationBadge };
