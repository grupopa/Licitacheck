import type { Route } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { QualificationCenter } from "@/components/analyses/qualification-center";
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
      <WorkspaceHeader
        eyebrow="Habilitação"
        title="Centro de certidões e documentos"
        description="Controle vencimentos, valide documentos e mantenha o pacote de habilitação pronto para os editais."
        actions={
          <Button asChild variant="outline" className="border-[#E5E7EB] dark:border-[#2B3A55] dark:bg-[#0F172A] dark:text-[#E2E8F0] dark:hover:bg-[#111C31]">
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
