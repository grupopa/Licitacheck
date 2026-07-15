"use client";

import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, Calendar, TrendingUp, Download, Filter, Building2, MapPin } from "lucide-react";
import { formatCurrencyBRL } from "@/lib/format";

interface ExpiringContract {
  id: string;
  numeroControlePncp: string;
  orgao: string;
  cnpjOrgao: string;
  uf: string;
  municipio: string | null;
  objeto: string;
  fornecedorAtual: string | null;
  cnpjFornecedor: string | null;
  valorContrato: number | null;
  dataInicioVigencia: string;
  dataFimVigencia: string;
  diasParaVencer: number;
  riskCategory: "CRITICO" | "ATENCAO" | "PLANEJAMENTO";
  situacao: string | null;
  linkPncp: string;
}

interface ExpiryStats {
  totalContracts: number;
  totalValue: number;
  byRisk: {
    CRITICO: number;
    ATENCAO: number;
    PLANEJAMENTO: number;
  };
  byUf: Record<string, number>;
}

interface ExpiringContractsResult {
  contracts: ExpiringContract[];
  stats: ExpiryStats;
  total: number;
}

const RISK_CONFIG = {
  CRITICO: {
    label: "Crítico",
    color: "destructive",
    days: "0-30 dias",
  },
  ATENCAO: {
    label: "Atenção",
    color: "warning",
    days: "31-90 dias",
  },
  PLANEJAMENTO: {
    label: "Planejamento",
    color: "default",
    days: "91-180 dias",
  },
} as const;

export function ExpiringContractsDashboard() {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ExpiringContractsResult | null>(null);
  const [filters, setFilters] = useState({
    uf: "",
    riskCategory: "",
    minValue: "",
    daysAhead: "180",
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filters.uf) params.set("uf", filters.uf);
      if (filters.riskCategory) params.set("riskCategory", filters.riskCategory);
      if (filters.minValue) params.set("minValue", filters.minValue);
      if (filters.daysAhead) params.set("daysAhead", filters.daysAhead);

      const response = await fetch(`/api/intelligence/expiring-contracts?${params}`);
      const result = await response.json();

      if (result.success) {
        setData(result.data);
      }
    } catch (error) {
      console.error("Erro ao carregar contratos:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleExportCSV = async () => {
    const params = new URLSearchParams();
    if (filters.uf) params.set("uf", filters.uf);
    if (filters.riskCategory) params.set("riskCategory", filters.riskCategory);
    params.set("format", "csv");

    window.open(`/api/intelligence/expiring-contracts?${params}`, "_blank");
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (!data) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-64">
          <p className="text-muted-foreground">Nenhum dado disponível</p>
        </CardContent>
      </Card>
    );
  }

  const { contracts, stats } = data;

  return (
    <div className="space-y-6">
      {/* Estatísticas */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold">{stats.totalContracts}</div>
            <p className="text-xs text-muted-foreground">Contratos vencendo</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="text-2xl font-bold">{formatCurrencyBRL(stats.totalValue)}</div>
            <p className="text-xs text-muted-foreground">Valor total</p>
          </CardContent>
        </Card>

        <Card className="border-red-200 bg-red-50">
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-red-700">{stats.byRisk.CRITICO}</div>
            <p className="text-xs text-red-600">Críticos (0-30 dias)</p>
          </CardContent>
        </Card>

        <Card className="border-amber-200 bg-amber-50">
          <CardContent className="pt-6">
            <div className="text-2xl font-bold text-amber-700">{stats.byRisk.ATENCAO}</div>
            <p className="text-xs text-amber-600">Atenção (31-90 dias)</p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Filtros
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-5">
            <Select value={filters.uf} onValueChange={(value) => setFilters({ ...filters, uf: value })}>
              <SelectTrigger>
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Todos</SelectItem>
                <SelectItem value="SP">São Paulo</SelectItem>
                <SelectItem value="RJ">Rio de Janeiro</SelectItem>
                <SelectItem value="MG">Minas Gerais</SelectItem>
                <SelectItem value="RS">Rio Grande do Sul</SelectItem>
                <SelectItem value="PR">Paraná</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={filters.riskCategory}
              onValueChange={(value) => setFilters({ ...filters, riskCategory: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Criticidade" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Todas</SelectItem>
                <SelectItem value="CRITICO">Crítico (0-30 dias)</SelectItem>
                <SelectItem value="ATENCAO">Atenção (31-90 dias)</SelectItem>
                <SelectItem value="PLANEJAMENTO">Planejamento (91-180 dias)</SelectItem>
              </SelectContent>
            </Select>

            <Input
              type="number"
              placeholder="Valor mínimo"
              value={filters.minValue}
              onChange={(e) => setFilters({ ...filters, minValue: e.target.value })}
            />

            <Select value={filters.daysAhead} onValueChange={(value) => setFilters({ ...filters, daysAhead: value })}>
              <SelectTrigger>
                <SelectValue placeholder="Prazo" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="30">30 dias</SelectItem>
                <SelectItem value="90">90 dias</SelectItem>
                <SelectItem value="180">180 dias</SelectItem>
                <SelectItem value="365">365 dias</SelectItem>
              </SelectContent>
            </Select>

            <div className="flex gap-2">
              <Button onClick={fetchData} className="flex-1">
                Aplicar
              </Button>
              <Button variant="outline" onClick={handleExportCSV}>
                <Download className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lista de Contratos */}
      <Card>
        <CardHeader>
          <CardTitle>Contratos Próximos do Vencimento</CardTitle>
          <CardDescription>
            Oportunidades de renovação identificadas automaticamente via PNCP
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {contracts.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                Nenhum contrato encontrado com os filtros selecionados
              </p>
            ) : (
              contracts.map((contract) => (
                <Card key={contract.id} className="border-l-4" style={{ borderLeftColor: getRiskColor(contract.riskCategory) }}>
                  <CardContent className="pt-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center gap-2">
                          <Badge variant={RISK_CONFIG[contract.riskCategory].color as any}>
                            {RISK_CONFIG[contract.riskCategory].label}
                          </Badge>
                          <Badge variant="outline">
                            <Calendar className="h-3 w-3 mr-1" />
                            {contract.diasParaVencer} dias
                          </Badge>
                        </div>

                        <h4 className="font-semibold text-sm line-clamp-2">{contract.objeto}</h4>

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          <div className="flex items-center gap-1">
                            <Building2 className="h-3 w-3" />
                            {contract.orgao}
                          </div>
                          <div className="flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {contract.municipio}, {contract.uf}
                          </div>
                          {contract.fornecedorAtual && (
                            <div className="flex items-center gap-1">
                              <TrendingUp className="h-3 w-3" />
                              Fornecedor: {contract.fornecedorAtual}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-4 text-sm">
                          <div>
                            <span className="text-muted-foreground">Valor: </span>
                            <span className="font-semibold">
                              {contract.valorContrato ? formatCurrencyBRL(contract.valorContrato) : "Não informado"}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Vencimento: </span>
                            <span className="font-semibold">
                              {new Date(contract.dataFimVigencia).toLocaleDateString("pt-BR")}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2">
                        <Button size="sm" variant="outline" asChild>
                          <a href={contract.linkPncp} target="_blank" rel="noopener noreferrer">
                            Ver no PNCP
                          </a>
                        </Button>
                        <Button size="sm" variant="default">
                          Analisar
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function getRiskColor(risk: "CRITICO" | "ATENCAO" | "PLANEJAMENTO"): string {
  switch (risk) {
    case "CRITICO":
      return "#ef4444";
    case "ATENCAO":
      return "#f59e0b";
    case "PLANEJAMENTO":
      return "#3b82f6";
  }
}
