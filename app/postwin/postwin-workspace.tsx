"use client";

import { useEffect, useState } from "react";
import {
  Package,
  FileText,
  TrendingUp,
  Plus,
  ChevronRight,
  Building2,
  Calendar,
  DollarSign,
} from "lucide-react";

import { WorkspacePage, WorkspaceHeader, MetricCard, SectionCard } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PostWinCaseCard } from "./components/PostWinCaseCard";
import { ExecutionSummary } from "./components/ExecutionSummary";
import { ExecutionSummaryV2 } from "./components/ExecutionSummaryV2";
import { InstrumentList } from "./components/InstrumentList";
import { SupplyOrderForm } from "./components/SupplyOrderForm";
import { DeliveryList, type Delivery } from "./components/DeliveryList";
import { FinancialSummaryPanel } from "./components/FinancialSummaryPanel";

interface PostWinCase {
  id: string;
  caseName: string;
  status: string;
  agencyName: string | null;
  agencyCnpj: string | null;
  wonValueCents: number | null;
  wonAt: string | null;
  opportunityId: string;
  opportunityNum: string | null;
  createdAt: string;
  _count?: {
    instruments: number;
    executionItems: number;
    supplyOrders: number;
  };
  instruments?: Array<{
    id: string;
    type: string;
    number: string;
    valueCents: number | null;
    status: string;
  }>;
  executionItems?: Array<{
    id: string;
    description: string;
    awardedQuantity: number | null;
    deliveredQuantity: number | null;
    unit: string | null;
    status: string;
  }>;
  supplyOrders?: Array<{
    id: string;
    orderNumber: string;
    status: string;
    orderDate: string | null;
    items: Array<{
      id: string;
      description: string;
      requestedQuantity: number;
    }>;
  }>;
}

export function PostWinWorkspace() {
  const [cases, setCases] = useState<PostWinCase[]>([]);
  const [selectedCase, setSelectedCase] = useState<PostWinCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [showSupplyOrderForm, setShowSupplyOrderForm] = useState(false);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);

  async function fetchCases() {
    try {
      const res = await fetch("/api/postwin?limit=50");
      if (res.ok) {
        const data = await res.json();
        setCases(data.items || []);
        // Auto-select first case if available
        if (data.items?.length > 0 && !selectedCase) {
          setSelectedCase(data.items[0]);
        }
      }
    } catch (error) {
      console.error("Error fetching cases:", error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchCases();
  }, []);

  async function fetchCaseDetails(caseId: string) {
    try {
      const res = await fetch(`/api/postwin?id=${caseId}`);
      if (res.ok) {
        const data = await res.json();
        setSelectedCase(data);
      }
    } catch (error) {
      console.error("Error fetching case details:", error);
    }
  }

  async function fetchDeliveries(caseId: string) {
    try {
      const res = await fetch(`/api/postwin/deliveries?postWinCaseId=${caseId}`);
      if (res.ok) {
        const data = await res.json();
        setDeliveries(data.deliveries || []);
      }
    } catch (error) {
      console.error("Error fetching deliveries:", error);
    }
  }

  async function handleCreateDelivery(data: any) {
    const res = await fetch("/api/postwin/deliveries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || "Erro ao criar entrega");
    }
    return res.json();
  }

  async function handleRegisterAcceptance(data: any) {
    const res = await fetch("/api/postwin/acceptances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.error || "Erro ao registrar aceite");
    }
    return res.json();
  }

  function handleCaseSelect(caseItem: PostWinCase) {
    fetchCaseDetails(caseItem.id);
    fetchDeliveries(caseItem.id);
  }

  function formatCurrency(cents: number | null | undefined): string {
    if (!cents) return "R$ 0,00";
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(cents / 100);
  }

  function formatDate(dateStr: string | null | undefined): string {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleDateString("pt-BR");
  }

  const totalValue = cases.reduce((sum, c) => sum + (c.wonValueCents || 0), 0);

  if (loading) {
    return (
      <WorkspacePage className="max-w-[1720px] 2xl:max-w-[1820px]">
        <div className="space-y-4">
          <Skeleton className="h-20 w-full" />
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-48" />
            <Skeleton className="h-48 lg:col-span-2" />
          </div>
        </div>
      </WorkspacePage>
    );
  }

  return (
    <WorkspacePage className="max-w-[1720px] 2xl:max-w-[1820px]">
      <WorkspaceHeader
        eyebrow="Pos-licitacao"
        title="Post-Win Workspace"
        description="Gerencie suas vitorias: contratos, execucao e supply orders"
      />

      {/* Resumo rapido */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Casos ganhos"
          value={String(cases.length)}
          tone="neutral"
        />
        <MetricCard
          label="Valor total"
          value={formatCurrency(totalValue)}
          tone="success"
        />
        <MetricCard
          label="Contratos/ARPs"
          value={String(cases.reduce((sum, c) => sum + (c._count?.instruments || 0), 0))}
          tone="info"
        />
        <MetricCard
          label="Supply Orders"
          value={String(cases.reduce((sum, c) => sum + (c._count?.supplyOrders || 0), 0))}
          tone="neutral"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Lista de casos */}
        <div className="lg:col-span-1">
          <SectionCard
            title="Casos"
            subtitle={`${cases.length} vitoria(s)`}
            actions={
              <Button size="sm" variant="outline">
                <Plus className="h-4 w-4" />
                Novo
              </Button>
            }
          >
            {cases.length === 0 ? (
              <div className="py-8 text-center">
                <Package className="mx-auto h-12 w-12 text-muted-foreground/50" />
                <p className="mt-3 text-sm text-muted-foreground">
                  Nenhum caso criado ainda
                </p>
                <Button size="sm" className="mt-4" variant="outline">
                  Criar primeiro caso
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {cases.map((caseItem) => (
                  <PostWinCaseCard
                    key={caseItem.id}
                    postWinCase={caseItem}
                    isSelected={selectedCase?.id === caseItem.id}
                    onClick={() => handleCaseSelect(caseItem)}
                  />
                ))}
              </div>
            )}
          </SectionCard>
        </div>

        {/* Detalhes do caso selecionado */}
        <div className="lg:col-span-2 space-y-4">
          {selectedCase ? (
            <>
              {/* Header do caso */}
              <div className="surface p-5">
                <div className="flex items-start justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-semibold text-foreground">
                        {selectedCase.caseName}
                      </h2>
                      <Badge
                        variant={
                          selectedCase.status === "ACTIVE"
                            ? "success"
                            : selectedCase.status === "DRAFT"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {selectedCase.status === "ACTIVE"
                          ? "Ativo"
                          : selectedCase.status === "DRAFT"
                            ? "Rascunho"
                            : selectedCase.status}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                      {selectedCase.agencyName && (
                        <span className="flex items-center gap-1.5">
                          <Building2 className="h-4 w-4" />
                          {selectedCase.agencyName}
                        </span>
                      )}
                      {selectedCase.wonAt && (
                        <span className="flex items-center gap-1.5">
                          <Calendar className="h-4 w-4" />
                          Ganho em {formatDate(selectedCase.wonAt)}
                        </span>
                      )}
                      {selectedCase.wonValueCents && (
                        <span className="flex items-center gap-1.5">
                          <DollarSign className="h-4 w-4" />
                          {formatCurrency(selectedCase.wonValueCents)}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button variant="ghost" size="sm">
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Resumo de execucao V2 */}
              <ExecutionSummaryV2
                postWinCaseId={selectedCase.id}
                formatCurrency={formatCurrency}
              />

              {/* Instrumentos e Supply Orders */}
              <div className="grid gap-4 sm:grid-cols-2">
                <InstrumentList
                  postWinCaseId={selectedCase.id}
                  instruments={selectedCase.instruments || []}
                />
                <SectionCard
                  title="Supply Orders"
                  subtitle={`${selectedCase.supplyOrders?.length || 0} ordem(ns)`}
                  actions={
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setShowSupplyOrderForm(true)}
                    >
                      <Plus className="h-4 w-4" />
                      Nova
                    </Button>
                  }
                >
                  {selectedCase.supplyOrders && selectedCase.supplyOrders.length > 0 ? (
                    <div className="space-y-3">
                      {selectedCase.supplyOrders.map((order) => (
                        <div
                          key={order.id}
                          className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/30 p-3"
                        >
                          <div>
                            <p className="font-medium text-foreground">
                              {order.orderNumber}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {order.items.length} item(ns)
                            </p>
                          </div>
                          <Badge
                            variant={
                              order.status === "COMPLETED"
                                ? "success"
                                : order.status === "DRAFT"
                                  ? "neutral"
                                  : "warning"
                            }
                          >
                            {order.status === "COMPLETED"
                              ? "Concluida"
                              : order.status === "DRAFT"
                                ? "Rascunho"
                                : "Em progresso"}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-6 text-center">
                      <FileText className="mx-auto h-10 w-10 text-muted-foreground/50" />
                      <p className="mt-2 text-sm text-muted-foreground">
                        Nenhuma supply order
                      </p>
                    </div>
                  )}
                </SectionCard>
              </div>

              {/* Entregas */}
              <DeliveryList
                postWinCaseId={selectedCase.id}
                deliveries={deliveries}
                onRefresh={() => fetchDeliveries(selectedCase.id)}
                onCreateDelivery={handleCreateDelivery}
                onRegisterAcceptance={handleRegisterAcceptance}
              />

              {/* Resumo Financeiro */}
              <FinancialSummaryPanel
                postWinCaseId={selectedCase.id}
              />
            </>
          ) : (
            <div className="surface flex h-96 flex-col items-center justify-center p-8 text-center">
              <TrendingUp className="h-16 w-16 text-primary/30" />
              <h3 className="mt-4 text-lg font-medium text-foreground">
                Selecione um caso
              </h3>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                Escolha um caso na lista ao lado para visualizar os detalhes de
                execucao, contratos e supply orders.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Dialog para criar Supply Order */}
      {showSupplyOrderForm && selectedCase && (
        <SupplyOrderForm
          postWinCaseId={selectedCase.id}
          onClose={() => setShowSupplyOrderForm(false)}
          onSuccess={() => {
            setShowSupplyOrderForm(false);
            fetchCaseDetails(selectedCase.id);
          }}
        />
      )}
    </WorkspacePage>
  );
}
