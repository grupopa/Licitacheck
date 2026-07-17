import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  if (compact) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50 px-4 py-6 text-center">
        <Icon className="h-8 w-8 text-neutral-500/60" />
        <p className="mt-2 text-sm font-medium text-neutral-500">{title}</p>
        {action ? <div className="mt-3">{action}</div> : null}
      </div>
    );
  }

  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 bg-neutral-50 px-6 py-12 text-center">
      <div className="icon-tile h-12 w-12">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-neutral-900">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-neutral-500">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
