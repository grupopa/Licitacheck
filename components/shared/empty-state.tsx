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
    <div className="relative flex min-h-[260px] flex-col items-center justify-center overflow-hidden rounded-[30px] border border-dashed border-border/80 bg-gradient-to-br from-white via-white to-secondary/45 px-6 py-10 text-center">
      <div className="absolute inset-x-0 top-0 h-24 bg-[radial-gradient(circle_at_top,rgba(14,116,144,0.08),transparent_55%)]" />
      <div className="relative rounded-[24px] border border-white/80 bg-white/95 p-4 shadow-[0_18px_36px_-24px_rgba(15,23,42,0.35)]">
        <Icon className="h-7 w-7 text-primary" />
      </div>
      <h3 className="relative mt-5 text-xl font-semibold">{title}</h3>
      <p className="relative mt-3 max-w-md text-sm leading-6 text-muted-foreground">
        {description}
      </p>
    </div>
  );
}
