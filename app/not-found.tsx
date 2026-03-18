import Link from "next/link";

import { Button } from "@/components/ui/button";
import { DEFAULT_DASHBOARD_PATH } from "@/lib/constants";

export default function NotFound() {
  return (
    <div className="surface mx-auto max-w-2xl space-y-4 p-8 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted-foreground">
        Conteúdo não localizado
      </p>
      <h1 className="text-3xl font-semibold">Não encontramos esta análise.</h1>
      <p className="text-sm text-muted-foreground">
        Verifique o identificador do caso ou volte para a dashboard.
      </p>
      <Button asChild>
        <Link href={DEFAULT_DASHBOARD_PATH}>Voltar para a dashboard</Link>
      </Button>
    </div>
  );
}
