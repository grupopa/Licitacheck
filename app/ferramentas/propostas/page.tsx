import Link from "next/link";
import type { Route } from "next";
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  Plus,
  Clock,
  Pencil,
  Download,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { Button } from "@/components/ui/button";
import { NewStandaloneProposalButton } from "@/components/proposals/new-standalone-proposal-button";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { formatCurrencyBRL, formatDate } from "@/lib/format";
import { requireCurrentUser } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Rascunho",
  GENERATED: "Gerada",
  SENT: "Enviada",
};

export default async function PropostasListPage() {
  const user = await requireCurrentUser();

  const proposals = await prisma.proposal.findMany({
    where: { userId: user.id },
    include: {
      items: { select: { id: true, unitPrice: true, quantity: true } },
      opportunity: { select: { id: true, caseName: true, agency: true } },
    },
    orderBy: { updatedAt: "desc" },
    take: 100,
  });

  return (
    <WorkspacePage>
      <Breadcrumb
        items={[
          { label: "Ferramentas", href: "/ferramentas" },
          { label: "Propostas" }
        ]}
        className="mb-3"
      />
      <WorkspaceHeader
        eyebrow="Propostas"
        title="Minhas Propostas"
        description="Gerencie propostas criadas a partir das suas licitações ou independentes."
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={"/ferramentas" as Route}>
                <ArrowLeft className="h-4 w-4 mr-1" /> Ferramentas
              </Link>
            </Button>
            <NewStandaloneProposalButton />
            <Button asChild size="sm">
              <Link href={"/opportunities" as Route}>
                <Plus className="h-4 w-4 mr-1" /> Nova vinculada
              </Link>
            </Button>
          </div>
        }
      />

      {proposals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted px-6 py-16 text-center">
          <FileText className="mx-auto h-10 w-10 text-muted-foreground/50" />
          <h3 className="mt-4 text-lg font-semibold text-foreground">Nenhuma proposta ainda</h3>
          <p className="mt-2 text-sm text-muted-foreground max-w-md mx-auto">
            Crie propostas vinculadas a licitações ou independentes para clientes diretos.
          </p>
          <div className="mt-6 flex justify-center gap-2">
            <NewStandaloneProposalButton />
            <Button asChild variant="outline" className="gap-2">
              <Link href={"/opportunities" as Route}>
                <ArrowRight className="h-4 w-4" />
                Ir para Minhas Licitações
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {proposals.map((p) => {
            const totalValue = p.items.reduce(
              (sum: number, item: { unitPrice: number; quantity: number }) => sum + (Number(item.unitPrice ?? 0) * (item.quantity ?? 0)),
              0
            );

            return (
              <article
                key={p.id}
                className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5 shadow-sm transition hover:border-primary/30 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-semibold text-foreground">
                      {p.proposalNumber}
                    </h3>
                    <Badge variant={p.status === "DRAFT" ? "neutral" : p.status === "GENERATED" ? "success" : "info"}>
                      {STATUS_LABELS[p.status] ?? p.status}
                    </Badge>
                    {p.variantName && (
                      <Badge variant="outline" className="text-xs">{p.variantName}</Badge>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {p.opportunity?.caseName ?? "Sem licitação vinculada"}
                    {p.opportunity?.agency ? ` · ${p.opportunity.agency}` : ""}
                  </p>
                  <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5" />
                      {p.items.length} {p.items.length === 1 ? "item" : "itens"}
                    </span>
                    {totalValue > 0 && (
                      <span className="font-semibold text-foreground">
                        {formatCurrencyBRL(totalValue)}
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDate(p.updatedAt.toISOString())}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/opportunities/${p.opportunityId}/proposal` as Route}>
                      <Pencil className="h-3.5 w-3.5 mr-1" /> Editar
                    </Link>
                  </Button>
                  {p.status !== "DRAFT" && (
                    <Button asChild size="sm">
                      <Link href={`/api/proposals/download/${p.id}` as Route}>
                        <Download className="h-3.5 w-3.5 mr-1" /> PDF
                      </Link>
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </WorkspacePage>
  );
}
