import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Eye, FileText, CheckCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

interface RecentAnalysisProps {
  id: string;
  title: string;
  status: "completed" | "in_progress" | "pending";
  createdAt: Date;
  decision: "participate" | "careful" | "not_participate";
  riskLevel: "low" | "medium" | "high";
}

export function DashboardRecentAnalysis({ analysis }: { analysis: RecentAnalysisProps }) {
  const statusColors = {
    completed: "bg-green-100 text-green-800",
    in_progress: "bg-blue-100 text-blue-800",
    pending: "bg-yellow-100 text-yellow-800",
  };

  const decisionColors = {
    participate: "bg-green-100 text-green-800",
    careful: "bg-yellow-100 text-yellow-800",
    not_participate: "bg-red-100 text-red-800",
  };

  const riskColors = {
    low: "bg-green-100 text-green-800",
    medium: "bg-yellow-100 text-yellow-800",
    high: "bg-red-100 text-red-800",
  };

  const statusLabels = {
    completed: "Concluída",
    in_progress: "Em andamento",
    pending: "Pendente",
  };

  const decisionLabels = {
    participate: "Participar",
    careful: "Analisar com cuidado",
    not_participate: "Não participar",
  };

  const riskLabels = {
    low: "Baixo",
    medium: "Médio",
    high: "Alto",
  };

  return (
    <div className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50 transition-colors">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-gray-100 rounded-lg">
          <Eye className="h-4 w-4 text-gray-600" />
        </div>
        <div>
          <h4 className="text-sm font-medium text-gray-900 line-clamp-1">{analysis.title}</h4>
          <div className="flex items-center gap-2 mt-1">
            <Badge
              variant="outline"
              className={`text-xs ${statusColors[analysis.status]}`}
            >
              {statusLabels[analysis.status]}
            </Badge>
            <Badge
              variant="outline"
              className={`text-xs ${decisionColors[analysis.decision]}`}
            >
              {decisionLabels[analysis.decision]}
            </Badge>
          </div>
        </div>
      </div>
      <div className="text-right">
        <p className="text-xs text-gray-500 mb-1">
          {formatDistanceToNow(analysis.createdAt, { addSuffix: true, locale: ptBR })}
        </p>
        <div className="flex items-center gap-1">
          <span className="text-xs text-gray-600">Risco:</span>
          <Badge
            variant="outline"
            className={`text-xs ${riskColors[analysis.riskLevel]}`}
          >
            {riskLabels[analysis.riskLevel]}
          </Badge>
        </div>
      </div>
    </div>
  );
}