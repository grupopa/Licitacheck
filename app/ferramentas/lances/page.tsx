import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import { SniperLicenseManager } from "@/components/sniper/sniper-license-manager";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { getToolSuiteFeatureRequirement, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

// Preenchido quando a extensão for aprovada na Chrome Web Store.
// Use a constante local p/ não depender do env.ts (mantido pelo outro agente).
const EXTENSION_STORE_URL: string | null = null;

export default async function DisputasLancesPage() {
  const user = await requireCurrentUser();
  const planKey = normalizeAppPlanKey(user.subscription.plan.key);
  const requirement = getToolSuiteFeatureRequirement(planKey, "BID_AUTOMATION");

  return (
    <WorkspacePage className="mx-auto max-w-4xl">
      <Breadcrumb
        items={[
          { label: "Ferramentas", href: "/ferramentas" },
          { label: "Automação de Disputa" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Ferramentas"
        title="Automação de Disputa"
        description="Gerencie as licenças da extensão Sniper Comprasnet. A chave de API é a licença: sem uma chave válida, a extensão opera apenas em modo visual (sniper desarmado)."
        actions={
          <Button asChild variant="outline" className="border-border">
            <Link href={"/ferramentas" as Route} className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar para ferramentas
            </Link>
          </Button>
        }
      />

      {requirement.allowed ? (
        <SniperLicenseManager extensionStoreUrl={EXTENSION_STORE_URL} />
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
            Esta ferramenta fica disponível a partir do plano {requiredPlanLabel}.
          </p>
          <Button asChild size="sm" className="mt-3 bg-primary text-primary-foreground hover:bg-primary/95">
            <Link href="/pricing">Fazer upgrade</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}