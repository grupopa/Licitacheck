import { cn } from "@/lib/utils";

type RecommendationBadge = "PARTICIPAR" | "NAO_PARTICIPAR";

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
      <span className="inline-flex items-center rounded-full bg-[#F0FDF4] px-2.5 py-0.5 text-[10px] font-semibold text-[#16A34A]">
        ✓ Vale a pena
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-[#FEF2F2] px-2.5 py-0.5 text-[10px] font-semibold text-[#DC2626]">
      ✕ Deixa passar
    </span>
  );
}

export function RecommendationList({ items }: { items: RecommendationItem[] }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_2px_8px_rgba(0,0,0,0.05)]">
      <div className="border-b border-[#E5E7EB] px-5 py-4">
        <h3 className="text-sm font-semibold text-[#0A2540]">Recomendações</h3>
        <p className="mt-0.5 text-xs text-[#64748B]">Últimas análises realizadas</p>
      </div>

      <div className="divide-y divide-[#F3F4F6]">
        {items.length === 0 && (
          <div className="px-5 py-8 text-center text-sm text-[#64748B]">
            Nenhuma recomendação disponível.
          </div>
        )}
        {items.map((item) => (
          <div key={item.id} className="flex items-start gap-3 px-5 py-4 transition-colors hover:bg-[#F6F9FC]">
            <div className="mt-0.5 shrink-0">
              <Badge type={item.badge} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-[#0A2540]">{item.title}</p>
              <p className="mt-0.5 truncate text-xs text-[#64748B]">
                {item.agency} · {item.location}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-sm font-semibold text-[#0A2540]">{item.value}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export type { RecommendationItem, RecommendationBadge };
