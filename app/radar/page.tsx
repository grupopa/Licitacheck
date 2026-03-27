import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { RadarOpportunitiesPanel } from "@/components/radar/radar-opportunities-panel";
import {
  WorkspaceHeader,
  WorkspacePage
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RadarPage() {
  await requireCurrentUser();

  return (
    <WorkspacePage className="max-w-[1720px] 2xl:max-w-[1820px]">
      <WorkspaceHeader
        eyebrow="Encontrar"
        title="Radar de licitacoes"
        description="Filtre por estado, cidade, modalidade e palavra-chave para priorizar oportunidades com rapidez."
        actions={
          <Button asChild className="bg-[#22C55E] text-white hover:bg-[#16A34A]">
            <Link href="/opportunities/new" className="gap-2">
              Nova oportunidade
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        }
      />
      <RadarOpportunitiesPanel />
    </WorkspacePage>
  );
}
