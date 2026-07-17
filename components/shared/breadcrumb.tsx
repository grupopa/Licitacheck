import type { Route } from "next";
import Link from "next/link";
import { ChevronRight, Home } from "lucide-react";

import { cn } from "@/lib/utils";

export interface BreadcrumbItem {
  label: string;
  href?: Route;
}

export function Breadcrumb({
  items,
  className,
}: {
  items: BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn("flex items-center gap-1", className)}>
      <Link
        href={"/inicio" as Route}
        className="inline-flex items-center gap-1 text-sm text-neutral-500 transition-colors hover:text-neutral-900"
      >
        <Home className="h-3.5 w-3.5" />
      </Link>
      {items.map((item, index) => {
        const isLast = index === items.length - 1;

        return (
          <span key={item.label} className="flex items-center gap-1">
            <ChevronRight className="h-3.5 w-3.5 text-neutral-500/50" />
            {isLast || !item.href ? (
              <span className={cn(
                "text-sm",
                isLast ? "font-medium text-neutral-900" : "text-neutral-500"
              )}>
                {item.label}
              </span>
            ) : (
              <Link
                href={item.href}
                className="text-sm text-neutral-500 transition-colors hover:text-neutral-900"
              >
                {item.label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
