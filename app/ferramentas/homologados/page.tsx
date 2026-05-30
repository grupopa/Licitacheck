import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import { ToolHomologatedProcesses } from "@/components/opportunities/tool-homologated-processes";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { getToolSuiteFeatureRequirement, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function HomologatedProcessesToolPage() {
  const user = await requireCurrentUser();
  const planKey = normalizeAppPlanKey(user.subscription.plan.key);
  const requirement = getToolSuiteFeatureRequirement(planKey, "HOMOLOGATED_SEARCH");

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Ferramentas"
        title="Busca de preços praticados e atas homologadas"
        description="Consulta isolada em ambiente próprio para evitar poluição visual com outros módulos."
        actions={
          <Button
            asChild
            variant="outline"
            className="border-border dark:border-[#2B3A55] dark:bg-[#0F172A] dark:text-[#E2E8F0] dark:hover:bg-[#111C31]"
          >
            <Link href={"/ferramentas" as Route} className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar para ferramentas
            </Link>
          </Button>
        }
      />

      {requirement.allowed ? (
        <ToolHomologatedProcesses />
      ) : (
        <LockedToolState requiredPlanLabel={requirement.requiredPlanLabel} />
      )}
    </WorkspacePage>
  );
}

function LockedToolState({ requiredPlanLabel }: { requiredPlanLabel: string }) {
  return (
    <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-background px-5 py-5 dark:border-[#2B3A55] dark:bg-[#0F172A]">
      <div className="flex items-start gap-3">
        <span className="rounded-lg border border-[#CBD5E1] bg-white p-2 text-muted-foreground dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#94A3B8]">
          <Lock className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-semibold text-foreground dark:text-[#E2E8F0]">
            Recurso bloqueado no plano atual
          </p>
          <p className="mt-1 text-sm text-muted-foreground dark:text-[#94A3B8]">
            Esta ferramenta fica disponivel a partir do plano {requiredPlanLabel}.
          </p>
          <Button asChild size="sm" className="mt-3 bg-primary text-primary-foreground hover:bg-primary/95">
            <Link href="/pricing">Fazer upgrade</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
