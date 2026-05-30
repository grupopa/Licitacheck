import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

import { cn } from "@/lib/utils";

export type BannerVariant = "info" | "success" | "warning" | "error";

const bannerStyles: Record<BannerVariant, { bg: string; border: string; icon: string; iconComponent: typeof Info }> = {
  info: {
    bg: "bg-primary/5 dark:bg-primary/10",
    border: "border-primary/20",
    icon: "text-primary",
    iconComponent: Info,
  },
  success: {
    bg: "bg-success/5 dark:bg-success/10",
    border: "border-success/20",
    icon: "text-success",
    iconComponent: CheckCircle2,
  },
  warning: {
    bg: "bg-warning/5 dark:bg-warning/10",
    border: "border-warning/20",
    icon: "text-warning-foreground",
    iconComponent: AlertCircle,
  },
  error: {
    bg: "bg-destructive/5 dark:bg-destructive/10",
    border: "border-destructive/20",
    icon: "text-destructive",
    iconComponent: AlertCircle,
  },
};

export function Banner({
  variant = "info",
  title,
  children,
  onDismiss,
  className,
}: {
  variant?: BannerVariant;
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  const style = bannerStyles[variant];
  const Icon = style.iconComponent;

  return (
    <div
      role="alert"
      className={cn(
        "flex gap-3 rounded-xl border px-4 py-3",
        style.bg,
        style.border,
        className
      )}
    >
      <Icon className={cn("h-5 w-5 shrink-0 mt-0.5", style.icon)} />
      <div className="min-w-0 flex-1">
        {title && (
          <p className="text-sm font-semibold text-foreground">{title}</p>
        )}
        <div className={cn("text-sm text-muted-foreground", title && "mt-1")}>
          {children}
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 rounded-lg p-1 text-muted-foreground/50 transition-colors hover:text-muted-foreground"
          aria-label="Dispensar"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
