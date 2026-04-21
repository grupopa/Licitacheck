import * as React from "react";

import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<"input">>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        className={cn(
          "flex h-11 w-full rounded-xl border border-input/90 bg-card px-3.5 py-2 text-sm shadow-sm outline-none transition placeholder:text-muted-foreground focus-visible:border-primary/45 focus-visible:ring-2 focus-visible:ring-ring/20 dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#E2E8F0] dark:placeholder:text-[#94A3B8] dark:shadow-none",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
