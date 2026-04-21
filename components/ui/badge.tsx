import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-tight transition-colors",
  {
    variants: {
      variant: {
        default: "border-primary/15 bg-primary/10 text-primary",
        success: "border-success/15 bg-success/10 text-success",
        warning: "border-warning/25 bg-warning/15 text-[#92400E] dark:text-[#FDE68A]",
        destructive: "border-destructive/15 bg-destructive/10 text-destructive",
        outline: "border-border/80 bg-card/80 text-foreground",
        secondary: "border-transparent bg-secondary/90 text-secondary-foreground"
      }
    },
    defaultVariants: {
      variant: "default"
    }
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
