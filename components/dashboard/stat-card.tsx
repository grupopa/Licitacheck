import type { LucideIcon } from "lucide-react";

import { Card, CardContent, CardHeader } from "@/components/ui/card";

export function StatCard({
  title,
  value,
  description,
  icon: Icon
}: {
  title: string;
  value: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <Card className="animate-slide-up surface h-full bg-gradient-to-br from-white via-white to-slate-50/70">
      <CardHeader className="flex flex-row items-start justify-between gap-4 pb-3">
        <div className="space-y-2">
          <p className="panel-label">{title}</p>
          <div className="text-3xl font-semibold tracking-tight text-slate-900 md:text-[34px]">
            {value}
          </div>
        </div>
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-[18px] border border-primary/10 bg-primary/10 text-primary">
          <Icon className="h-[18px] w-[18px]" />
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <p className="text-sm leading-6 text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}
