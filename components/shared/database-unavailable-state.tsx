import { AlertTriangle } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";

export function DatabaseUnavailableState() {
  return (
    <EmptyState
      icon={AlertTriangle}
      title="Banco de dados indisponível"
      description="Configure o PostgreSQL, execute o Prisma e recarregue a aplicação para acessar os dados do MVP."
    />
  );
}
