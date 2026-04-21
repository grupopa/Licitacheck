import * as React from "react";

import { cn } from "@/lib/utils";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => {
  return (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-[140px] w-full rounded-xl border border-input/90 bg-card px-3.5 py-3 text-sm text-foreground shadow-sm outline-none transition placeholder:text-muted-foreground focus-visible:border-primary/45 focus-visible:ring-2 focus-visible:ring-ring/20 dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#E2E8F0] dark:placeholder:text-[#94A3B8] dark:shadow-none",
        className
      )}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";
