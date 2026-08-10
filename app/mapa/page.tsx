import Link from "next/link";
import { Lock } from "lucide-react";

import { RadarMapPanel } from "@/components/map/radar-map-panel";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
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
            <Button asChild>
              <Link href="/pricing">Fazer upgrade</Link>
            </Button>
          }
        />

        <SectionCard
          title="Modulo bloqueado no plano atual"
          subtitle={`Disponível a partir do plano ${mapRequirement.requiredPlanLabel}.`}
        >
          <div className="subtle-card border-dashed px-5 py-5">
            <div className="flex items-start gap-3">
              <span className="icon-tile border-border/80 bg-background text-muted-foreground">
                <Lock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Mapa de licitacoes indisponivel no plano atual
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Faca upgrade para liberar visualizacao geografica, filtros por regiao e priorizacao
                  territorial de licitacoes.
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
    <WorkspacePage className="max-w-[1720px] 2xl:max-w-[1820px]">
      <Breadcrumb
        items={[
          { label: "Mapa de licitações", href: "/mapa" }
        ]}
        className="mb-3"
      />
      <RadarMapPanel />
    </WorkspacePage>
  );
}
