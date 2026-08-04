"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RADAR_PAGE_SIZE_OPTIONS, type RadarPageSizeOption } from "./radar-types";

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
    <label className="min-w-36 flex-1 text-xs font-medium text-neutral-500">
      {label}
      <select
        aria-label={label}
        className="mt-1 h-11 w-full appearance-none rounded-2xl border border-neutral-200 bg-white px-3 text-sm text-neutral-900 outline-none transition-all duration-200 focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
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
  onPageSizeChange,
  showPageNumbers = false,
  totalItems,
  pageSize,
  className,
}: {
  currentPage: number;
  totalPages: number;
  isPending: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: RadarPageSizeOption) => void;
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
      <div className="inline-flex items-center gap-1 rounded-2xl border border-neutral-200 bg-neutral-50 p-1">
        <Button
          type="button" variant="ghost" size="sm"
          className="h-9 rounded-xl px-3 text-xs text-neutral-600 hover:bg-white hover:text-neutral-900"
          disabled={currentPage <= 1 || isPending}
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        >
          Anterior
        </Button>
        <span className="px-2 text-xs font-semibold text-neutral-500" aria-current="page">
          {startItem && endItem && totalItems
            ? `Mostrando ${startItem}-${endItem} de ${totalItems}`
            : `Página ${currentPage} de ${totalPages}`}
        </span>
        <Button
          type="button" variant="ghost" size="sm"
          className="h-9 rounded-xl px-3 text-xs text-neutral-600 hover:bg-white hover:text-neutral-900"
          disabled={currentPage >= totalPages || isPending}
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
        >
          Próxima
        </Button>
      </div>
      {onPageSizeChange && (
        <div className="inline-flex items-center gap-1 rounded-2xl border border-neutral-200 bg-neutral-50 p-1">
          {RADAR_PAGE_SIZE_OPTIONS.map((size) => (
            <Button
              key={size}
              type="button"
              variant={pageSize === size ? "default" : "ghost"}
              size="sm"
              className={cn(
                "h-9 rounded-xl px-2 text-xs",
                pageSize === size
                  ? "bg-blue-600 text-white hover:bg-blue-700"
                  : "text-neutral-600 hover:bg-white hover:text-neutral-900"
              )}
              disabled={isPending}
              onClick={() => onPageSizeChange(size)}
            >
              {size}
            </Button>
          ))}
        </div>
      )}
      {showPageNumbers ? (
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-neutral-200 bg-white p-1">
          {pageNumbers.map((pageNumber) => (
            <Button
              key={pageNumber} type="button"
              variant={currentPage === pageNumber ? "default" : "ghost"}
              size="sm"
              aria-current={currentPage === pageNumber ? "page" : undefined}
              className={cn(
                "h-9 min-w-9 rounded-xl px-2 text-xs",
                currentPage === pageNumber
                  ? "bg-blue-600 text-white hover:bg-blue-700"
                  : "text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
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
