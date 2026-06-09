"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { Search, Satellite, Activity } from "lucide-react";
import { cn } from "@/lib/utils";

const RadarOpportunitiesPanel = dynamic(
  () =>
    import("@/components/radar/radar-opportunities-panel").then(
      (mod) => mod.RadarOpportunitiesPanel
    ),
  { ssr: false, loading: () => <TabSkeleton /> }
);

const AlertaLicitacaoPanel = dynamic(
  () =>
    import("@/components/radar/alerta-licitacao-panel").then(
      (mod) => mod.AlertaLicitacaoPanel
    ),
  { ssr: false, loading: () => <TabSkeleton /> }
);

type TabId = "oportunidades" | "alerta" | "saude";

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: "oportunidades", label: "Oportunidades", icon: Search },
  { id: "alerta", label: "Alerta Licitação", icon: Satellite },
  { id: "saude", label: "Saúde", icon: Activity },
];

export function RadarTabs() {
  const [activeTab, setActiveTab] = useState<TabId>("oportunidades");

  return (
    <>
      <div className="flex items-center gap-1 mb-6 border-b border-border overflow-x-auto">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setActiveTab(id)}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap",
              activeTab === id
                ? "text-primary border-primary"
                : "text-muted-foreground border-transparent hover:text-foreground hover:border-border"
            )}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === "oportunidades" && <RadarOpportunitiesPanel />}
      {activeTab === "alerta" && <AlertaLicitacaoPanel />}
      {activeTab === "saude" && <SaudeConectoresPanel />}
    </>
  );
}

function SaudeConectoresPanel() {
  const [connectors, setConnectors] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/radar/alerta/health");
        if (!res.ok) throw new Error("Falha ao carregar saúde.");

        const alertaHealth = await res.json();
        const connectorsList = [];

        try {
          const gazetteRes = await fetch("/api/radar/alerta/health");
          const gazetteData = await gazetteRes.json();
          const source = gazetteData.source;
          if (source) {
            connectorsList.push(gazetteData);
          }
        } catch {}

        connectorsList.push(alertaHealth);
        setConnectors(connectorsList);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <div className="h-5 w-48 animate-pulse rounded bg-white/10" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg px-4 py-3 text-sm">
        {error}
      </div>
    );
  }

  return (
    <div className="rounded-3xl border border-border/20 bg-card p-5">
      <h2 className="text-lg font-semibold text-foreground mb-4">
        Saúde dos Conectores
      </h2>
      <div className="space-y-3">
        {connectors.map((c) => (
          <div
            key={c.source}
            className="flex items-center justify-between p-4 border border-border rounded-xl"
          >
            <div>
              <p className="text-sm font-medium text-foreground">{c.source}</p>
              <p className="text-xs text-muted-foreground">
                {c.enabled ? "Ativo" : "Inativo"}
                {c.status ? ` · ${c.status}` : ""}
                {c.note ? ` · ${c.note}` : ""}
              </p>
            </div>
            {c.responseMs && (
              <span className="text-xs text-muted-foreground">
                {c.responseMs}ms
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function TabSkeleton() {
  return (
    <div className="space-y-4">
      <div className="rounded-3xl border border-border/20 bg-card p-5">
        <div className="h-5 w-48 animate-pulse rounded bg-white/10" />
        <div className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-2xl bg-white/10" />
          ))}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-44 animate-pulse rounded-2xl border border-white/10 bg-card"
          />
        ))}
      </div>
    </div>
  );
}
