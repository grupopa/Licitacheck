import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface OpportunitySummaryProps {
  data: {
    total: number;
    highPriority: number;
    mediumPriority: number;
    lowPriority: number;
    byStatus: {
      pending: number;
      analyzing: number;
      approved: number;
      rejected: number;
      won: number;
      lost: number;
    };
  };
}

export function DashboardOpportunitySummary({ data }: OpportunitySummaryProps) {
  const statusColors = {
    pending: "bg-yellow-100 text-yellow-800",
    analyzing: "bg-blue-100 text-blue-800",
    approved: "bg-green-100 text-green-800",
    rejected: "bg-red-100 text-red-800",
    won: "bg-emerald-100 text-emerald-800",
    lost: "bg-gray-100 text-gray-800",
  };

  const statusLabels = {
    pending: "Pendente",
    analyzing: "Analisando",
    approved: "Aprovado",
    rejected: "Rejeitado",
    won: "Vencida",
    lost: "Perdida",
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-gray-600">Total de Oportunidades</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold text-gray-900">{data.total}</div>
          <div className="flex items-center mt-2">
            <span className="text-sm text-green-600">+12% vs mês anterior</span>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-gray-600">Prioridade Alta</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold text-red-600">{data.highPriority}</div>
          <div className="text-sm text-gray-600 mt-1">Críticas para atenção</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-gray-600">Prioridade Média</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold text-yellow-600">{data.mediumPriority}</div>
          <div className="text-sm text-gray-600 mt-1">Requer análise</div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium text-gray-600">Prioridade Baixa</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-3xl font-bold text-green-600">{data.lowPriority}</div>
          <div className="text-sm text-gray-600 mt-1">Monitorar</div>
        </CardContent>
      </Card>

      <Card className="md:col-span-2 lg:col-span-4">
        <CardHeader>
          <CardTitle className="text-sm font-medium text-gray-600">Por Status</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {Object.entries(data.byStatus).map(([status, count]) => (
              <Badge
                key={status}
                variant="secondary"
                className={cn(
                  "text-xs font-medium",
                  statusColors[status as keyof typeof statusColors]
                )}
              >
                {statusLabels[status as keyof typeof statusLabels]}: {count}
              </Badge>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}