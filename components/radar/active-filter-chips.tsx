"use client";

import { X } from "lucide-react";

import { cn } from "@/lib/utils";

export type ActiveFilter = {
  key: string;
  label: string;
  value: string;
  onRemove: () => void;
};

export function ActiveFilterChips({
  filters,
  onClearAll,
  className
}: {
  filters: ActiveFilter[];
  onClearAll?: () => void;
  className?: string;
}) {
  if (filters.length === 0) return null;

  return (
    <div
      className={cn(
        "flex flex-wrap items-center gap-1.5",
        className
      )}
      role="list"
      aria-label="Filtros ativos"
    >
      {filters.map((filter) => (
        <button
          key={filter.key}
          type="button"
          role="listitem"
          onClick={filter.onRemove}
          className={cn(
            "group inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/60 px-2 py-1 text-xs font-medium text-foreground",
            "transition-colors hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          )}
          aria-label={`Remover filtro ${filter.label}: ${filter.value}`}
        >
          <span className="text-muted-foreground">{filter.label}:</span>
          <span>{filter.value}</span>
          <X
            className="h-3 w-3 shrink-0 text-muted-foreground transition-colors group-hover:text-destructive"
            aria-hidden="true"
          />
        </button>
      ))}
      {onClearAll && filters.length > 1 ? (
        <button
          type="button"
          onClick={onClearAll}
          className={cn(
            "ml-1 inline-flex items-center rounded-md px-2 py-1 text-xs font-medium text-muted-foreground",
            "transition-colors hover:bg-muted hover:text-foreground",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          )}
        >
          Limpar tudo
        </button>
      ) : null}
    </div>
  );
}
