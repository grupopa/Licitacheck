import type { LucideIcon } from "lucide-react";

export function StatCard({
  title,
  value,
  description,
  icon: Icon
}: {
  title: string;
  value: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white p-6">
      <div className="flex items-start justify-between">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EFF6FF]">
          <Icon className="h-5 w-5 text-[#2563EB]" />
        </div>
      </div>
      <div className="mt-4">
        <p className="text-sm font-medium text-[#475467]">{title}</p>
        <p className="mt-1 text-3xl font-semibold text-[#0B0F1A]">{value}</p>
        <p className="mt-1 text-xs text-[#9CA3AF]">{description}</p>
      </div>
    </div>
  );
}
