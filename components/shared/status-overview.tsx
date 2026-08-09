"use client";

import type { Route } from "next";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface StatusSegment {
  label: string;
  count: number;
  color: string;
  href?: Route;
}

export function StatusOverview({
  title = "Resumo por status",
  description,
  segments,
  total,
  className,
}: {
  title?: string;
  description?: string;
  segments: StatusSegment[];
  total?: number;
  className?: string;
}) {
  const computedTotal = total ?? segments.reduce((sum, s) => sum + s.count, 0);

  if (computedTotal === 0) {
    return (
      <div className={cn("rounded-xl border border-dashed border-border bg-neutral-100/20 px-5 py-8 text-center", className)}>
        <p className="text-sm font-medium text-muted-foreground">Sem dados para exibir</p>
      </div>
    );
  }

  return (
    <div className={cn("space-y-4", className)}>
      {(title || description) && (
        <div>
          {title && <p className="panel-label">{title}</p>}
          {description && (
            <p className="mt-1 text-sm text-muted-foreground">{description}</p>
          )}
        </div>
      )}

      {/* Barra horizontal empilhada */}
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-neutral-100">
        {segments.map((segment, i) => {
          const pct = computedTotal > 0 ? (segment.count / computedTotal) * 100 : 0;
          if (pct <= 0) return null;
          return (
            <div
              key={segment.label}
              className={cn(
                "h-full transition-all duration-500",
                i === 0 && "rounded-l-full",
                i === segments.length - 1 && "rounded-r-full"
              )}
              style={{
                width: `${pct}%`,
                backgroundColor: segment.color,
              }}
              title={`${segment.label}: ${segment.count} (${Math.round(pct)}%)`}
            />
          );
        })}
      </div>

      {/* Legenda */}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {segments.map((segment) => {
          const pct =
            computedTotal > 0 ? Math.round((segment.count / computedTotal) * 100) : 0;

          const inner = (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5">
              <div
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: segment.color }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-foreground">
                  {segment.label}
                </p>
                <p className="text-xs text-muted-foreground">
                  {segment.count} {segment.count === 1 ? "item" : "itens"}
                  <span className="ml-1">· {pct}%</span>
                </p>
              </div>
            </div>
          );

          if (segment.href) {
            return (
              <Link key={segment.label} href={segment.href} className="block transition hover:opacity-80">
                {inner}
              </Link>
            );
          }

          return <div key={segment.label}>{inner}</div>;
        })}
      </div>
    </div>
  );
}
