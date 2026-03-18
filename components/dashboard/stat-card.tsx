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
    <Card className="animate-slide-up bg-gradient-to-br from-white via-white to-slate-50/80">
      <CardHeader className="flex flex-row items-start justify-between gap-4 pb-4">
        <div className="space-y-3">
          <p className="panel-label">{title}</p>
          <div className="text-4xl font-semibold tracking-tight text-slate-900">{value}</div>
        </div>
        <div className="inline-flex h-14 w-14 items-center justify-center rounded-[22px] border border-primary/10 bg-primary/10 text-primary">
          <Icon className="h-5 w-5" />
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm leading-6 text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}
