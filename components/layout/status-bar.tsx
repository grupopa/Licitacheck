"use client";

import { useEffect, useState } from "react";
import { Clock, FileText, AlertTriangle } from "lucide-react";

interface StatusKpi {
  label: string;
  value: number;
  icon: "clock" | "file" | "alert";
}

const iconMap = {
  clock: Clock,
  file: FileText,
  alert: AlertTriangle,
} as const;

export function StatusBar() {
  const [kpis, setKpis] = useState<StatusKpi[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function fetchKpis() {
      try {
        const res = await fetch("/api/dashboard/status-kpis");
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json.ok) {
          setKpis(json.kpis);
        }
      } catch {
        // silently ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchKpis();
    return () => { cancelled = true; };
  }, []);

  if (loading || kpis.length === 0) return null;

  return (
    <div className="hidden items-center gap-3 xl:flex">
      {kpis.map((kpi) => {
        const Icon = iconMap[kpi.icon];
        return (
          <div
            key={kpi.label}
            className="flex items-center gap-1.5 rounded-lg border border-neutral-200/60 bg-neutral-50 px-2.5 py-1 text-xs text-neutral-500"
          >
            <Icon className="h-3.5 w-3.5" />
            <span className="font-medium tabular-nums">{kpi.value}</span>
            <span className="hidden lg:inline">{kpi.label}</span>
          </div>
        );
      })}
    </div>
  );
}
