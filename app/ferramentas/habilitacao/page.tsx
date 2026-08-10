import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { QualificationCenter } from "@/components/analyses/qualification-center";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { Button } from "@/components/ui/button";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { requireCurrentUser } from "@/server/auth/session";
import { getQualificationCenterSnapshot } from "@/server/services/compliance/qualification-center-service";

export const dynamic = "force-dynamic";

export default async function QualificationToolsPage() {
  const user = await requireCurrentUser();
  const snapshot = await getQualificationCenterSnapshot({
    userId: user.id
  });

  return (
    <WorkspacePage>
      <Breadcrumb
        items={[
          { label: "Ferramentas", href: "/ferramentas" },
          { label: "Habilitação" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Habilitação"
        title="Centro de certidões e documentos"
        description="Controle vencimentos, valide documentos e mantenha o pacote de habilitação pronto para os editais."
        actions={
          <Button asChild variant="outline" className="border-border">
            <Link href={"/ferramentas" as Route} className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar para ferramentas
            </Link>
          </Button>
        }
      />
      <QualificationCenter initialSnapshot={snapshot} />
    </WorkspacePage>
  );
}
