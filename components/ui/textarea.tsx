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
        "flex min-h-[140px] w-full rounded-[20px] border border-input/90 bg-white/90 px-4 py-3 text-sm text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.82)] outline-none transition placeholder:text-muted-foreground focus-visible:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring/25 dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#E2E8F0] dark:placeholder:text-[#94A3B8] dark:shadow-none",
        className
      )}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";
