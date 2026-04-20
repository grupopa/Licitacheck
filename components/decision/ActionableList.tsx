import { AlertTriangle, Circle, ShieldAlert } from "lucide-react";

import { cn } from "@/lib/utils";

type ActionPriority = "critical" | "warning" | "neutral";

function hasHighPriorityTerm(value: string) {
  return /atestado|autorização|autorizacao|prazo inferior|obrigatório|obrigatorio/i.test(value);
}

function getActionPriority(item: string, index: number): ActionPriority {
  if (index === 0 || hasHighPriorityTerm(item)) return "critical";
  if (index === 1) return "warning";
  return "neutral";
}

const actionPriorityStyle: Record<
  ActionPriority,
  {
    icon: typeof ShieldAlert;
    row: string;
    iconClassName: string;
    text: string;
  }
> = {
  critical: {
    icon: ShieldAlert,
    row: "border-[#FECACA] bg-[#FEF2F2] shadow-[0_14px_32px_-28px_rgba(220,38,38,0.75)]",
    iconClassName: "text-[#DC2626]",
    text: "font-bold text-[#7F1D1D]"
  },
  warning: {
    icon: AlertTriangle,
    row: "border-[#FDE68A] bg-[#FFFBEB] shadow-[0_14px_32px_-28px_rgba(217,119,6,0.7)]",
    iconClassName: "text-[#D97706]",
    text: "font-semibold text-[#78350F]"
  },
  neutral: {
    icon: Circle,
    row: "border-[#E5E7EB] bg-white shadow-sm",
    iconClassName: "text-[#94A3B8]",
    text: "font-medium text-[#1F2937]"
  }
};

function prioritizeItems(items: string[]) {
  return [...items]
    .filter(Boolean)
    .sort((a, b) => Number(hasHighPriorityTerm(b)) - Number(hasHighPriorityTerm(a)))
    .slice(0, 4);
}

export function ActionableList({
  items,
  className
}: {
  items: string[];
  className?: string;
}) {
  const visibleItems = prioritizeItems(items);

  if (visibleItems.length === 0) return null;

  return (
    <section className={cn("space-y-3", className)}>
      <div>
        <h3 className="text-lg font-bold text-[#111827]">O que você precisa validar</h3>
        <p className="mt-1 text-sm leading-6 text-[#64748B]">
          Pontos obrigatórios antes de avançar com preço, documentos ou proposta.
        </p>
      </div>
      <ul className="grid gap-2.5">
        {visibleItems.map((item, index) => {
          const priority = getActionPriority(item, index);
          const style = actionPriorityStyle[priority];
          const Icon = style.icon;

          return (
            <li
              key={`${item}-${index}`}
              className={cn("flex gap-3 rounded-lg border px-4 py-3", style.row)}
            >
              <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", style.iconClassName)} />
              <span className={cn("line-clamp-2 text-sm leading-6", style.text)}>{item}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
