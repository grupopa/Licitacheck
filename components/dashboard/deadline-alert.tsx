import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Clock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

interface DeadlineAlertProps {
  id: string;
  title: string;
  deadline: Date;
  priority: "high" | "medium" | "low";
  status: "registration" | "bid_submission" | "analysis";
}

export function DashboardDeadlineAlert({ deadline, priority, status, title }: DeadlineAlertProps) {
  const priorityColors = {
    high: "bg-red-100 text-red-800 border-red-200",
    medium: "bg-yellow-100 text-yellow-800 border-yellow-200",
    low: "bg-green-100 text-green-800 border-green-200",
  };

  const statusLabels = {
    registration: "Registro",
    bid_submission: "Envio de Proposta",
    analysis: "Análise",
  };

  const isUrgent = deadline <= new Date(Date.now() + 3 * 24 * 60 * 60 * 1000); // 3 days

  return (
    <div className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50 transition-colors">
      <div className="flex items-center gap-3">
        <Clock className={`h-5 w-5 ${isUrgent ? "text-red-600" : "text-gray-600"}`} />
        <div>
          <h4 className="text-sm font-medium text-gray-900 line-clamp-1">{title}</h4>
          <div className="flex items-center gap-2 mt-1">
            <Badge
              variant="outline"
              className={`text-xs ${priorityColors[priority]}`}
            >
              {priority === "high" ? "Alta" : priority === "medium" ? "Média" : "Baixa"} prioridade
            </Badge>
            <span className="text-xs text-gray-500">
              {statusLabels[status]}
            </span>
          </div>
        </div>
      </div>
      <div className="text-right">
        <p className="text-sm font-medium text-gray-900">
          {formatDistanceToNow(deadline, { addSuffix: true, locale: ptBR })}
        </p>
        {isUrgent && (
          <p className="text-xs text-red-600 mt-1">Urgente!</p>
        )}
      </div>
    </div>
  );
}