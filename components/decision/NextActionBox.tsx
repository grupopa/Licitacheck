import { ArrowRightCircle } from "lucide-react";

import { cn } from "@/lib/utils";

export function NextActionBox({
  nextAction,
  className
}: {
  nextAction: string;
  className?: string;
}) {
  if (!nextAction) return null;

  return (
    <section
      className={cn(
        "rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] px-5 py-5 shadow-[0_18px_42px_-28px_rgba(37,99,235,0.65)]",
        className
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-[#0F172A]">Próximo passo</h3>
          <p className="mt-1 text-sm leading-6 text-[#475569]">Execute esta ação antes de avançar.</p>
        </div>
        <button
          type="button"
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2563EB] px-5 py-3 text-sm font-bold text-white shadow-[0_14px_30px_-18px_rgba(37,99,235,0.9)] transition hover:bg-[#1D4ED8] sm:w-auto"
        >
          <ArrowRightCircle className="h-5 w-5" />
          <span className="line-clamp-1 text-left">{nextAction}</span>
        </button>
      </div>
    </section>
  );
}
