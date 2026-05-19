import { ShieldCheck } from "lucide-react";

import { SectionCard, WorkspacePage } from "@/components/workspace/ops-components";
import { TcuBatchPanel } from "@/components/shared/tcu-batch-panel";
import { requireCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function CertidoesTcuPage() {
  await requireCurrentUser();

  return (
    <WorkspacePage>
      <SectionCard
        title="Certidões TCU em Massa"
        subtitle="Consulte TCU, CEIS e CNEP para múltiplos CNPJs de uma vez. Ideal para verificar fornecedores concorrentes ou validar habilitação em lote."
      >
        <div className="mb-4 rounded-md bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 p-3">
          <div className="flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-blue-600 mt-0.5" />
            <div className="text-xs text-blue-700 dark:text-blue-300 space-y-1">
              <p className="font-medium">Fontes consultadas:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>TCU — Certidão Consolidada de Licitantes Inidôneos</li>
                <li>CEIS — Cadastro Nacional de Empresas Inidôneas e Suspensas (Portal da Transparência)</li>
                <li>CNEP — Cadastro Nacional de Empresas Punidas (Portal da Transparência)</li>
              </ul>
              <p className="text-blue-600 dark:text-blue-400">Máximo de 50 CNPJs por consulta. Resultados exportáveis em CSV.</p>
            </div>
          </div>
        </div>

        <TcuBatchPanel />
      </SectionCard>
    </WorkspacePage>
  );
}
