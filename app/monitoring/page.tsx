import Link from "next/link";
import dynamicImport from "next/dynamic";
import { Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { getToolSuiteFeatureRequirement } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

const MonitoringV2Dashboard = dynamicImport(
  () => import("@/components/monitoring/monitoring-v2-dashboard").then((mod) => mod.MonitoringV2Dashboard),
  {
    loading: () => (
      <WorkspacePage>
        <div className="grid gap-4 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-36 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      </WorkspacePage>
    )
  }
);

const MonitoredLinksPanel = dynamicImport(
  () => import("@/components/monitoring/monitored-links-panel").then((mod) => mod.MonitoredLinksPanel),
  { loading: () => <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" /> }
);

export default async function MonitoringPage() {
  const user = await requireCurrentUser();
  const monitoringRequirement = getToolSuiteFeatureRequirement(
    user.subscription.plan.key,
    "CHAT_MONITORING"
  );

  if (!monitoringRequirement.allowed) {
    return (
      <WorkspacePage>
        <WorkspaceHeader
          eyebrow="Ponte de notificacoes"
          title="Recebimento de atualizacoes do monitor local"
          description="Tela dedicada para receber atualizacoes do aplicativo do cliente e distribuir alertas por e-mail e WhatsApp."
          actions={
            <Button asChild>
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Modulo bloqueado no plano atual"
          subtitle={`Disponivel a partir do plano ${monitoringRequirement.requiredPlanLabel}.`}
        >
          <div className="subtle-card border-dashed px-5 py-5">
            <div className="flex items-start gap-3">
              <span className="icon-tile border-border/80 bg-card text-muted-foreground">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Ponte de notificacoes indisponivel no plano atual
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Faca upgrade para liberar a ponte de recebimento do monitor local, alertas operacionais e entrega por canais externos.
                </p>
                <Button asChild size="sm" className="mt-3">
                  <Link href="/pricing">Ir para planos</Link>
                </Button>
              </div>
            </div>
          </div>
        </SectionCard>
      </WorkspacePage>
    );
  }

  return (
    <div className="space-y-6">
      <MonitoringV2Dashboard />
      <div className="mx-auto max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
        <MonitoredLinksPanel />
      </div>
    </div>
  );
}
