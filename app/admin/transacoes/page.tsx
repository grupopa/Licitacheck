import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { PLAN_KEY_LABELS } from "@/lib/constants";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import { getAdminBillingOverview } from "@/server/admin/admin-service";
import { requireCurrentAdmin } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminTransactionsPage() {
  await requireCurrentAdmin();
  const billing = await getAdminBillingOverview({
    transactionsLimit: 800
  });

  return (
    <div className="space-y-5">
      <section className="hero-panel px-7 py-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="panel-label">Financeiro</p>
            <h1 className="mt-2 text-3xl font-semibold md:text-[38px]">Gestao de transacoes</h1>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              Visao completa de pagamentos, compradores e status dos checkouts.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href="/admin">Voltar ao Admin</Link>
          </Button>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <SummaryCard
          label={`Recebido em ${billing.monthLabel}`}
          value={formatCurrencyBRL(billing.receivedCentsInMonth)}
        />
        <SummaryCard label="Aprovadas no mes" value={String(billing.approvedTransactionsInMonth)} />
        <SummaryCard label="Compradores no mes" value={String(billing.buyersInMonth)} />
        <SummaryCard label="Pendentes no mes" value={String(billing.pendingTransactionsInMonth)} />
        <SummaryCard label="Taxa de aprovacao" value={`${billing.approvalRatePercent.toFixed(2)}%`} />
      </div>

      <Card className="surface-strong">
        <CardHeader>
          <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="panel-label">Historico</p>
              <CardTitle className="mt-2">Transacoes recentes</CardTitle>
            </div>
            <div className="text-sm text-muted-foreground">
              {billing.recentTransactions.length} registros
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-hidden rounded-[24px] border border-border/70 bg-white/90">
            <Table>
              <TableHeader className="bg-slate-50/90">
                <TableRow className="hover:bg-slate-50/90">
                  <TableHead>Cliente</TableHead>
                  <TableHead>Plano</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Referencia</TableHead>
                  <TableHead>Criada em</TableHead>
                  <TableHead>Paga em</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {billing.recentTransactions.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground">
                      Nenhuma transacao registrada.
                    </TableCell>
                  </TableRow>
                ) : (
                  billing.recentTransactions.map((transaction) => (
                    <TableRow key={transaction.id}>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-slate-900">{transaction.userName}</p>
                          <p className="text-xs text-muted-foreground">{transaction.userEmail}</p>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {PLAN_KEY_LABELS[transaction.planKey]}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatCurrencyBRL(transaction.amountCents)}
                      </TableCell>
                      <TableCell>
                        <span className={statusBadgeClass(transaction.status)}>
                          {formatStatusLabel(transaction.status)}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground">
                        {transaction.externalReference}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(transaction.createdAt)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {transaction.paidAt ? formatDateTime(transaction.paidAt) : "-"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="workspace-stat-card-muted">
      <p className="panel-label">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  );
}

function formatStatusLabel(status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELED") {
  const labels: Record<"PENDING" | "APPROVED" | "REJECTED" | "CANCELED", string> = {
    PENDING: "Pendente",
    APPROVED: "Aprovada",
    REJECTED: "Rejeitada",
    CANCELED: "Cancelada"
  };

  return labels[status];
}

function statusBadgeClass(status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELED") {
  const base = "inline-flex rounded-full border px-2 py-0.5 text-xs";
  if (status === "APPROVED") {
    return `${base} border-emerald-300/70 bg-emerald-50 text-emerald-700`;
  }

  if (status === "PENDING") {
    return `${base} border-amber-300/70 bg-amber-50 text-amber-700`;
  }

  if (status === "REJECTED") {
    return `${base} border-rose-300/70 bg-rose-50 text-rose-700`;
  }

  return `${base} border-slate-300/70 bg-slate-50 text-slate-700`;
}
