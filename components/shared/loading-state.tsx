import { cn } from "@/lib/utils";

type LoadingVariant = "card" | "list" | "table" | "page" | "inline";

export function LoadingState({
  variant = "card",
  className,
  count = 1,
  rows = 3
}: {
  variant?: LoadingVariant;
  className?: string;
  count?: number;
  rows?: number;
}) {
  if (variant === "page") {
    return (
      <div className={cn("space-y-6", className)}>
        <div className="space-y-3">
          <div className="skeleton h-4 w-24 rounded" />
          <div className="skeleton h-9 w-2/3 rounded-xl" />
          <div className="skeleton h-5 w-1/2 rounded" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-32 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  if (variant === "table") {
    return (
      <div className={cn("space-y-3", className)}>
        <div className="skeleton h-10 w-full rounded-lg" />
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="skeleton h-12 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  if (variant === "list") {
    return (
      <div className={cn("space-y-3", className)}>
        {Array.from({ length: count }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 rounded-xl border border-neutral-200 p-4">
            <div className="skeleton h-10 w-10 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="skeleton h-4 w-3/4 rounded" />
              <div className="skeleton h-3 w-1/2 rounded" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (variant === "inline") {
    return <div className={cn("skeleton h-4 w-full rounded", className)} />;
  }

  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border border-neutral-200 bg-white p-5 space-y-4">
          <div className="flex items-start justify-between">
            <div className="skeleton h-10 w-10 rounded-xl" />
            <div className="skeleton h-5 w-12 rounded-full" />
          </div>
          <div className="space-y-2">
            <div className="skeleton h-8 w-16 rounded" />
            <div className="skeleton h-4 w-2/3 rounded" />
            <div className="skeleton h-3 w-1/2 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}
