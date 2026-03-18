"use client";

import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "inline-flex h-auto w-full flex-wrap gap-2 rounded-[26px] border border-white/80 bg-white/80 p-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)] backdrop-blur-xl",
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "rounded-[18px] px-4 py-2.5 text-sm font-semibold tracking-tight text-slate-500 transition-all duration-200 hover:bg-slate-100/80 hover:text-slate-800 data-[state=active]:bg-slate-900 data-[state=active]:text-white data-[state=active]:shadow-[0_14px_28px_-22px_rgba(15,23,42,0.8)]",
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("outline-none", className)} {...props} />;
}
