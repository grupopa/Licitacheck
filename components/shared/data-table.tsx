"use client";

import { useState, useMemo } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export type SortDirection = "asc" | "desc" | null;

export interface Column<T> {
  key: string;
  header: string;
  accessor: (row: T) => React.ReactNode;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  className?: string;
  headerClassName?: string;
  hideOnMobile?: boolean;
}

export interface DataTableProps<T> {
  data: T[];
  columns: Column<T>[];
  keyField: keyof T | ((row: T) => string);
  emptyMessage?: string;
  className?: string;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  data,
  columns,
  keyField,
  emptyMessage = "Nenhum registro encontrado.",
  className,
  onRowClick,
}: DataTableProps<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>(null);

  const handleSort = (column: Column<T>) => {
    if (!column.sortable || !column.sortValue) return;

    if (sortKey === column.key) {
      if (sortDir === "asc") {
        setSortDir("desc");
      } else if (sortDir === "desc") {
        setSortDir(null);
        setSortKey(null);
      } else {
        setSortDir("asc");
      }
    } else {
      setSortKey(column.key);
      setSortDir("asc");
    }
  };

  const sortedData = useMemo(() => {
    if (!sortKey || !sortDir) return data;

    const column = columns.find((c) => c.key === sortKey);
    if (!column?.sortValue) return data;

    return [...data].sort((a, b) => {
      const valA = column.sortValue!(a);
      const valB = column.sortValue!(b);

      let comparison = 0;
      if (typeof valA === "string" && typeof valB === "string") {
        comparison = valA.localeCompare(valB, "pt-BR", { sensitivity: "base" });
      } else {
        if (valA < valB) comparison = -1;
        if (valA > valB) comparison = 1;
      }

      return sortDir === "desc" ? -comparison : comparison;
    });
  }, [data, sortKey, sortDir, columns]);

  const getRowKey = (row: T): string => {
    if (typeof keyField === "function") return keyField(row);
    return String(row[keyField]);
  };

  return (
    <div className={cn("rounded-xl border border-neutral-200 overflow-hidden", className)}>
      <div className="table-scroll">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((column) => (
                <TableHead
                  key={column.key}
                  className={cn(
                    column.headerClassName,
                    column.hideOnMobile && "hidden md:table-cell",
                    column.sortable &&
                      column.sortValue &&
                      "cursor-pointer select-none hover:text-neutral-900 transition-colors"
                  )}
                  onClick={() => handleSort(column)}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {column.header}
                    {column.sortable && column.sortValue && (
                      <span className="inline-flex shrink-0">
                        {sortKey === column.key && sortDir === "asc" ? (
                          <ArrowUp className="h-3 w-3" />
                        ) : sortKey === column.key && sortDir === "desc" ? (
                          <ArrowDown className="h-3 w-3" />
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-30" />
                        )}
                      </span>
                    )}
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedData.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-32 text-center text-neutral-500"
                >
                  {emptyMessage}
                </TableCell>
              </TableRow>
            ) : (
              sortedData.map((row) => (
                <TableRow
                  key={getRowKey(row)}
                  className={cn(onRowClick && "cursor-pointer")}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  {columns.map((column) => (
                    <TableCell
                      key={column.key}
                      className={cn(
                        column.className,
                        column.hideOnMobile && "hidden md:table-cell"
                      )}
                    >
                      {column.accessor(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
