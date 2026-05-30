import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FileText, Clock } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

interface PendingProposalProps {
  id: string;
  title: string;
  status: "draft" | "review" | "pending_approval";
  deadline?: Date;
  lastModified: Date;
}

export function DashboardProposalsPending({ proposal }: { proposal: PendingProposalProps }) {
  const statusColors = {
    draft: "bg-gray-100 text-gray-800",
    review: "bg-blue-100 text-blue-800",
    pending_approval: "bg-yellow-100 text-yellow-800",
  };

  const statusLabels = {
    draft: "Rascunho",
    review: "Em revisão",
    pending_approval: "Aguardando aprovação",
  };

  return (
    <div className="flex items-center justify-between p-4 border rounded-lg hover:bg-gray-50 transition-colors">
      <div className="flex items-center gap-3">
        <div className="p-2 bg-gray-100 rounded-lg">
          <FileText className="h-4 w-4 text-gray-600" />
        </div>
        <div>
          <h4 className="text-sm font-medium text-gray-900 line-clamp-1">{proposal.title}</h4>
          <div className="flex items-center gap-2 mt-1">
            <Badge
              variant="outline"
              className={`text-xs ${statusColors[proposal.status]}`}
            >
              {statusLabels[proposal.status]}
            </Badge>
          </div>
        </div>
      </div>
      <div className="text-right">
        <p className="text-xs text-gray-500 mb-1">
          Modificado {formatDistanceToNow(proposal.lastModified, { addSuffix: true, locale: ptBR })}
        </p>
        {proposal.deadline && (
          <div className="flex items-center gap-1 text-xs">
            <Clock className="h-3 w-3 text-orange-600" />
            <span className="text-orange-600">
              Vence em {formatDistanceToNow(proposal.deadline, { addSuffix: true, locale: ptBR })}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}