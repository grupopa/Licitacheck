"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="min-w-36 flex-1 text-xs font-medium text-muted-foreground">
      {label}
      <select
        aria-label={label}
        className="mt-1 h-10 w-full rounded-2xl border border-white/10 bg-slate-950/40 px-3 text-sm text-foreground outline-none transition focus:border-[#3B82F6]/60 dark:[color-scheme:dark]"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={`${label}-${option.value}`} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function getVisiblePaginationPages(totalPages: number, currentPage: number) {
  const pages = new Set([1, totalPages]);
  for (let p = currentPage - 2; p <= currentPage + 2; p += 1) {
    if (p >= 1 && p <= totalPages) pages.add(p);
  }
  return Array.from(pages).sort((a, b) => a - b);
}

export function RadarPaginationControls({
  currentPage,
  totalPages,
  isPending,
  onPageChange,
  showPageNumbers = false,
  totalItems,
  pageSize,
  className,
}: {
  currentPage: number;
  totalPages: number;
  isPending: boolean;
  onPageChange: (page: number) => void;
  showPageNumbers?: boolean;
  totalItems?: number;
  pageSize?: number;
  className?: string;
}) {
  const pageNumbers = showPageNumbers ? getVisiblePaginationPages(totalPages, currentPage) : [];
  const startItem = totalItems && pageSize ? (currentPage - 1) * pageSize + 1 : null;
  const endItem = totalItems && pageSize ? Math.min(currentPage * pageSize, totalItems) : null;

  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-2", className)}>
      <div className="inline-flex items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.06] p-1 text-muted-foreground">
        <Button
          type="button" variant="ghost" size="sm"
          className="h-8 rounded-xl px-3 text-xs text-muted-foreground hover:bg-white/10 hover:text-foreground"
          disabled={currentPage <= 1 || isPending}
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        >
          Anterior
        </Button>
        <span className="px-2 text-xs font-semibold text-muted-foreground" aria-current="page">
          {startItem && endItem && totalItems
            ? `Mostrando ${startItem}-${endItem} de ${totalItems}`
            : `Página ${currentPage} de ${totalPages}`}
        </span>
        <Button
          type="button" variant="ghost" size="sm"
          className="h-8 rounded-xl px-3 text-xs text-muted-foreground hover:bg-white/10 hover:text-foreground"
          disabled={currentPage >= totalPages || isPending}
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
        >
          Próxima
        </Button>
      </div>
      {showPageNumbers ? (
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/25 p-1">
          {pageNumbers.map((pageNumber) => (
            <Button
              key={pageNumber} type="button"
              variant={currentPage === pageNumber ? "default" : "ghost"}
              size="sm"
              aria-current={currentPage === pageNumber ? "page" : undefined}
              className={cn(
                "h-8 min-w-8 rounded-xl px-2 text-xs",
                currentPage === pageNumber
                  ? "bg-[#2563EB] text-foreground hover:bg-[#1D4ED8]"
                  : "text-muted-foreground hover:bg-white/10 hover:text-foreground"
              )}
              disabled={isPending}
              onClick={() => onPageChange(pageNumber)}
            >
              {pageNumber}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
