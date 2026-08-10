import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft, Lock, PackageCheck } from "lucide-react";

import { SectionCard, WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { RecebimentoPanel } from "@/components/shared/recebimento-panel";
import { Button } from "@/components/ui/button";
import { getToolSuiteFeatureRequirement, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RecebimentoToolPage() {
  const user = await requireCurrentUser();
  const planKey = normalizeAppPlanKey(user.subscription.plan.key);
  const requirement = getToolSuiteFeatureRequirement(planKey, "CONTRACT_RECEIPT");

  return (
    <WorkspacePage>
      <Breadcrumb
        items={[
          { label: "Ferramentas", href: "/ferramentas" },
          { label: "Recebimento Contratual" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Ferramentas"
        title="Monitor de Recebimento Contratual"
        description="Controle prazos e checklist de recebimento provisório e definitivo conforme o Art. 140 da Lei 14.133/2021."
        actions={
          <Button
            asChild
            variant="outline"
            className="border-border"
          >
            <Link href={"/ferramentas" as Route} className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar para ferramentas
            </Link>
          </Button>
        }
      />

      {requirement.allowed ? (
        <SectionCard
          title="Dados do contrato"
          subtitle="Informe os dados da entrega para calcular prazos legais, status e checklist de recebimento."
        >
          <div className="mb-4 rounded-md border border-blue-200 bg-blue-50 p-3">
            <div className="flex items-start gap-2">
              <PackageCheck className="mt-0.5 h-4 w-4 text-blue-600" />
              <div className="space-y-1 text-xs text-blue-700">
                <p className="font-medium">Base legal — Lei 14.133/2021, Art. 140:</p>
                <ul className="list-disc space-y-0.5 pl-4">
                  <li>Recebimento provisório (Art. 140, I) — até 15 dias úteis</li>
                  <li>Recebimento definitivo (Art. 140, II) — até 90 dias</li>
                  <li>Liquidação da despesa (Art. 143)</li>
                </ul>
              </div>
            </div>
          </div>

          <RecebimentoPanel />
        </SectionCard>
      ) : (
        <LockedToolState requiredPlanLabel={requirement.requiredPlanLabel} />
      )}
    </WorkspacePage>
  );
}

function LockedToolState({ requiredPlanLabel }: { requiredPlanLabel: string }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-muted px-5 py-5">
      <div className="flex items-start gap-3">
        <span className="rounded-lg border border-border bg-background p-2 text-muted-foreground">
          <Lock className="h-4 w-4" />
        </span>
        <div>
          <p className="text-sm font-semibold text-foreground">
            Recurso bloqueado no plano atual
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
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
