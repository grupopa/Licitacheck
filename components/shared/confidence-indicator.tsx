import { Progress } from "@/components/ui/progress";
import { formatPercent } from "@/lib/format";

export function ConfidenceIndicator({ value }: { value: number }) {
  const indicatorClassName =
    value >= 0.85
      ? "bg-emerald-500"
      : value >= 0.65
        ? "bg-amber-500"
        : "bg-rose-500";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
        <span>Confiança</span>
        <span>{formatPercent(value)}</span>
      </div>
      <Progress value={value * 100} indicatorClassName={indicatorClassName} />
    </div>
  );
}
