import Link from "next/link";
import { Lock } from "lucide-react";

import { RadarMapPanel } from "@/components/map/radar-map-panel";
import { Button } from "@/components/ui/button";
import {
  SectionCard,
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { getWorkspaceModuleRequirement } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function MapaPage() {
  const user = await requireCurrentUser();
  const mapRequirement = getWorkspaceModuleRequirement(user.subscription.plan.key, "MAP");

  if (!mapRequirement.allowed) {
    return (
      <WorkspacePage>
        <WorkspaceHeader
          eyebrow="Mapa"
          title="Mapa de licitacoes"
          description="Visualizacao geografica para priorizar regioes com maior potencial."
          actions={
            <Button asChild className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]">
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Modulo bloqueado no plano atual"
          subtitle={`Disponivel a partir do plano ${mapRequirement.requiredPlanLabel}.`}
        >
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-5 py-5">
            <div className="flex items-start gap-3">
              <span className="rounded-lg border border-[#CBD5E1] bg-white p-2 text-[#64748B]">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[#0B0F1A]">
                  Mapa de licitacoes indisponivel no plano atual
                </p>
                <p className="mt-1 text-sm text-[#475467]">
                  Faca upgrade para liberar visualizacao geografica, filtros por regiao e priorizacao
                  territorial de licitacoes.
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

  return (
    <WorkspacePage className="max-w-[1720px] 2xl:max-w-[1820px]">
      <RadarMapPanel />
    </WorkspacePage>
  );
}
