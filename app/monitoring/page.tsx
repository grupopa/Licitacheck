import Link from "next/link";
import { Lock } from "lucide-react";

import { MonitoringV2Dashboard } from "@/components/monitoring/monitoring-v2-dashboard";
import { Button } from "@/components/ui/button";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { getToolSuiteFeatureRequirement } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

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
            <Button asChild className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Modulo bloqueado no plano atual"
          subtitle={`Disponivel a partir do plano ${monitoringRequirement.requiredPlanLabel}.`}
        >
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-5 py-5">
            <div className="flex items-start gap-3">
              <span className="rounded-lg border border-[#CBD5E1] bg-white p-2 text-[#64748B]">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[#0B0F1A]">
                  Ponte de notificacoes indisponivel no plano atual
                </p>
                <p className="mt-1 text-sm text-[#475467]">
                  Faca upgrade para liberar a ponte de recebimento do monitor local, alertas operacionais e entrega por canais externos.
                </p>
                <Button asChild size="sm" className="mt-3 bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
                  <Link href="/pricing">Ir para planos</Link>
                </Button>
              </div>
            </div>
          </div>
        </SectionCard>
      </WorkspacePage>
    );
  }

  return <MonitoringV2Dashboard />;
}
