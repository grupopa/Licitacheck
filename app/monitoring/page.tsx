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

const MonitoringCommandCenter = dynamicImport(
  () => import("@/components/monitoring/monitoring-command-center").then((mod) => mod.MonitoringCommandCenter),
  {
    loading: () => (
      <WorkspacePage>
        <div className="space-y-4">
          <div className="h-20 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl border border-neutral-200 bg-white" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-48 animate-pulse rounded-xl border border-neutral-200 bg-white" />
            ))}
          </div>
        </div>
      </WorkspacePage>
    )
  }
);

export default async function MonitoringPage() {
  const user = await requireCurrentUser();
  const monitoringRequirement = getToolSuiteFeatureRequirement(
    user.subscription.plan.key,
    "CHAT_MONITORING"
  );
  const monitoringQaUnlockEmails = (process.env.MONITORING_QA_UNLOCK_EMAILS ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  const hasMonitoringQaBypass =
    process.env.NODE_ENV !== "production" &&
    (user.email.toLowerCase().endsWith("@licitacheck.local") ||
      monitoringQaUnlockEmails.includes(user.email.toLowerCase()));

  if (!monitoringRequirement.allowed && !hasMonitoringQaBypass) {
    return (
      <WorkspacePage>
        <WorkspaceHeader
          eyebrow="Monitoramento"
          title="Central de Monitoramento"
          description="Centralize as mensagens capturadas pelo LicitaCheck Monitor e acompanhe alertas importantes das suas licitacoes."
          actions={
            <Button asChild>
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Modulo bloqueado no plano atual"
          subtitle={`Disponível a partir do plano ${monitoringRequirement.requiredPlanLabel}.`}
        >
          <div className="subtle-card border-dashed px-5 py-5">
            <div className="flex items-start gap-3">
              <span className="icon-tile border-neutral-200/80 bg-white text-neutral-500">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-neutral-900">
                  Central de monitoramento indisponivel no plano atual
                </p>
                <p className="mt-1 text-sm text-neutral-500">
                  Faca upgrade para liberar o monitoramento de mensagens, alertas operacionais e entrega por canais externos.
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

  return <MonitoringCommandCenter />;
}
