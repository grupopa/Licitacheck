import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  description
}: {
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F5F7FA] px-6 py-12 text-center dark:border-[#1E2A44] dark:bg-[#111C31]">
      <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[#EFF6FF] dark:bg-[#0F172A]">
        <Icon className="h-6 w-6 text-[#2563EB]" />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[#475467] dark:text-[#94A3B8]">
        {description}
      </p>
    </div>
  );
}
