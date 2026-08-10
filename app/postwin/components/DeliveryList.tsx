"use client";

import { useState } from "react";
import { Truck, Package, MapPin, Calendar, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SectionCard } from "@/components/workspace/ops-components";

export interface Delivery {
  id: string;
  deliveryNumber: string;
  mode: string;
  status: string;
  carrier?: string;
  trackingCode?: string;
  deliveryAddress?: string;
  deliveryCity?: string;
  deliveryState?: string;
  plannedAt?: string;
  expectedAt?: string;
  deliveredAt?: string;
  notes?: string;
  items: Array<{
    id: string;
    description: string;
    deliveredQuantity: number;
    unit?: string;
    brand?: string;
  }>;
  _count?: {
    acceptances: number;
  };
}

interface DeliveryListProps {
  postWinCaseId: string;
  supplyOrderId?: string;
  deliveries: Delivery[];
  onRefresh: () => void;
  onCreateDelivery: (data: CreateDeliveryInput) => Promise<void>;
  onRegisterAcceptance: (data: RegisterAcceptanceInput) => Promise<void>;
}

interface CreateDeliveryInput {
  postWinCaseId: string;
  supplyOrderId?: string;
  deliveryNumber: string;
  mode: string;
  deliveryAddress?: string;
  deliveryCity?: string;
  deliveryState?: string;
  expectedAt?: string;
  items: Array<{
    executionItemId?: string;
    description: string;
    brand?: string;
    model?: string;
    unit?: string;
    deliveredQuantity: number;
  }>;
}

interface RegisterAcceptanceInput {
  contractDeliveryId: string;
  deliveryItemId?: string;
  acceptedQuantity?: number;
  rejectedQuantity?: number;
  acceptedBy?: string;
  protocolNumber?: string;
  notes?: string;
  rejectionReason?: string;
}

export function DeliveryList({
  postWinCaseId,
  supplyOrderId,
  deliveries,
  onRefresh,
  onCreateDelivery,
  onRegisterAcceptance,
}: DeliveryListProps) {
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [showAcceptanceDialog, setShowAcceptanceDialog] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [accepting, setAccepting] = useState(false);

  // Form state
  const [deliveryNumber, setDeliveryNumber] = useState("");
  const [mode, setMode] = useState("INTERNAL_FULFILLMENT");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [expectedAt, setExpectedAt] = useState("");
  const [itemDescription, setItemDescription] = useState("");
  const [itemQuantity, setItemQuantity] = useState("");

  // Acceptance form
  const [acceptanceQty, setAcceptanceQty] = useState("");
  const [rejectedQty, setRejectedQty] = useState("0");
  const [acceptedBy, setAcceptedBy] = useState("");
  const [protocolNumber, setProtocolNumber] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");

  async function handleCreateDelivery() {
    if (!deliveryNumber || !itemDescription || !itemQuantity) return;

    setCreating(true);
    try {
      await onCreateDelivery({
        postWinCaseId,
        supplyOrderId,
        deliveryNumber,
        mode,
        deliveryAddress: address,
        deliveryCity: city,
        deliveryState: state,
        expectedAt,
        items: [
          {
            description: itemDescription,
            deliveredQuantity: parseFloat(itemQuantity),
          },
        ],
      });
      setShowCreateDialog(false);
      resetForm();
      onRefresh();
    } catch (error) {
      console.error("Error creating delivery:", error);
    } finally {
      setCreating(false);
    }
  }

  async function handleRegisterAcceptance(deliveryId: string) {
    setAccepting(true);
    try {
      await onRegisterAcceptance({
        contractDeliveryId: deliveryId,
        acceptedQuantity: acceptanceQty ? parseFloat(acceptanceQty) : undefined,
        rejectedQuantity: rejectedQty && parseFloat(rejectedQty) > 0 ? parseFloat(rejectedQty) : undefined,
        acceptedBy,
        protocolNumber,
        rejectionReason: rejectionReason || undefined,
      });
      setShowAcceptanceDialog(null);
      resetAcceptanceForm();
      onRefresh();
    } catch (error) {
      console.error("Error registering acceptance:", error);
    } finally {
      setAccepting(false);
    }
  }

  function resetForm() {
    setDeliveryNumber("");
    setMode("INTERNAL_FULFILLMENT");
    setAddress("");
    setCity("");
    setState("");
    setExpectedAt("");
    setItemDescription("");
    setItemQuantity("");
  }

  function resetAcceptanceForm() {
    setAcceptanceQty("");
    setRejectedQty("0");
    setAcceptedBy("");
    setProtocolNumber("");
    setRejectionReason("");
  }

  function formatDate(dateStr?: string | null): string {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleDateString("pt-BR");
  }

  function getStatusVariant(status: string): "success" | "warning" | "neutral" | "destructive" {
    switch (status) {
      case "ACCEPTED":
        return "success";
      case "DELIVERED":
      case "PARTIALLY_ACCEPTED":
        return "warning";
      case "CANCELLED":
        return "destructive";
      default:
        return "neutral";
    }
  }

  function getStatusLabel(status: string): string {
    switch (status) {
      case "DRAFT":
        return "Rascunho";
      case "READY":
        return "Pronto";
      case "IN_TRANSIT":
        return "Em transito";
      case "DELIVERED":
        return "Entregue";
      case "ACCEPTED":
        return "Aceito";
      case "PARTIALLY_ACCEPTED":
        return "Parcialmente aceito";
      case "CANCELLED":
        return "Cancelado";
      default:
        return status;
    }
  }

  function getModeLabel(mode: string): string {
    switch (mode) {
      case "INTERNAL_FULFILLMENT":
        return "Execucao interna";
      case "DIRECT_SUPPLIER":
        return "Entrega direta fornecedor";
      case "SERVICE":
        return "Servico";
      case "DIGITAL":
        return "Digital";
      default:
        return mode;
    }
  }

  const deliveredCount = deliveries.filter((d) =>
    ["DELIVERED", "ACCEPTED", "PARTIALLY_ACCEPTED"].includes(d.status)
  ).length;
  const acceptedCount = deliveries.filter((d) => d.status === "ACCEPTED").length;
  const pendingCount = deliveries.filter((d) =>
    ["READY", "IN_TRANSIT"].includes(d.status)
  ).length;

  return (
    <>
      <SectionCard
        title="Entregas"
        subtitle={`${deliveries.length} entrega(s) - ${acceptedCount} aceitas, ${pendingCount} pendentes`}
        actions={
          <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
            <DialogTrigger asChild>
              <Button size="sm" variant="outline">
                <Truck className="h-4 w-4" />
                Criar entrega
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle>Nova Entrega</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="deliveryNumber">Numero da entrega</Label>
                  <Input
                    id="deliveryNumber"
                    value={deliveryNumber}
                    onChange={(e) => setDeliveryNumber(e.target.value)}
                    placeholder="Ex: ENT-001"
                  />
                </div>
                <div>
                  <Label htmlFor="mode">Modalidade</Label>
                  <Select value={mode} onValueChange={setMode}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="INTERNAL_FULFILLMENT">
                        Execucao interna
                      </SelectItem>
                      <SelectItem value="DIRECT_SUPPLIER">
                        Entrega direta pelo fornecedor
                      </SelectItem>
                      <SelectItem value="SERVICE">Servico</SelectItem>
                      <SelectItem value="DIGITAL">Digital</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="city">Cidade</Label>
                    <Input
                      id="city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="state">Estado</Label>
                    <Input
                      id="state"
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="address">Endereco</Label>
                  <Input
                    id="address"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="expectedAt">Data prevista</Label>
                  <Input
                    id="expectedAt"
                    type="datetime-local"
                    value={expectedAt}
                    onChange={(e) => setExpectedAt(e.target.value)}
                  />
                </div>
                <div className="border-t pt-4">
                  <Label className="text-base font-medium">Item</Label>
                  <div className="mt-2 space-y-2">
                    <div>
                      <Label htmlFor="itemDescription" className="text-xs">
                        Descricao
                      </Label>
                      <Input
                        id="itemDescription"
                        value={itemDescription}
                        onChange={(e) => setItemDescription(e.target.value)}
                        placeholder="Descricao do item"
                      />
                    </div>
                    <div>
                      <Label htmlFor="itemQuantity" className="text-xs">
                        Quantidade
                      </Label>
                      <Input
                        id="itemQuantity"
                        type="number"
                        step="0.0001"
                        value={itemQuantity}
                        onChange={(e) => setItemQuantity(e.target.value)}
                        placeholder="0"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setShowCreateDialog(false)}
                  >
                    Cancelar
                  </Button>
                  <Button onClick={handleCreateDelivery} disabled={creating}>
                    {creating ? "Criando..." : "Criar entrega"}
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        }
      >
        {deliveries.length === 0 ? (
          <div className="py-8 text-center">
            <Truck className="mx-auto h-10 w-10 text-muted-foreground/50" />
            <p className="mt-2 text-sm text-muted-foreground">
              Nenhuma entrega registrada
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {deliveries.map((delivery) => (
              <div
                key={delivery.id}
                className="rounded-lg border border-border/50 bg-muted/30 p-3"
              >
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-foreground">
                        {delivery.deliveryNumber}
                      </p>
                      <Badge variant={getStatusVariant(delivery.status)}>
                        {getStatusLabel(delivery.status)}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Package className="h-3 w-3" />
                        {delivery.items.length} item(ns)
                      </span>
                      {delivery.deliveryCity && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {delivery.deliveryCity}/{delivery.deliveryState}
                        </span>
                      )}
                      {delivery.expectedAt && (
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Previsto: {formatDate(delivery.expectedAt)}
                        </span>
                      )}
                      {delivery.mode === "DIRECT_SUPPLIER" && (
                        <Badge variant="outline" className="text-xs">
                          Entrega direta
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    {delivery.status === "DELIVERED" && (
                      <Dialog
                        open={showAcceptanceDialog === delivery.id}
                        onOpenChange={(open) =>
                          setShowAcceptanceDialog(open ? delivery.id : null)
                        }
                      >
                        <DialogTrigger asChild>
                          <Button size="sm" variant="outline">
                            Registrar aceite
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-md">
                          <DialogHeader>
                            <DialogTitle>Registrar Aceite</DialogTitle>
                          </DialogHeader>
                          <div className="space-y-4">
                            <div>
                              <Label htmlFor="acceptanceQty">
                                Quantidade aceita
                              </Label>
                              <Input
                                id="acceptanceQty"
                                type="number"
                                step="0.0001"
                                value={acceptanceQty}
                                onChange={(e) => setAcceptanceQty(e.target.value)}
                                placeholder={String(
                                  delivery.items[0]?.deliveredQuantity || "0"
                                )}
                              />
                            </div>
                            <div>
                              <Label htmlFor="rejectedQty">
                                Quantidade rejeitada
                              </Label>
                              <Input
                                id="rejectedQty"
                                type="number"
                                step="0.0001"
                                value={rejectedQty}
                                onChange={(e) => setRejectedQty(e.target.value)}
                              />
                            </div>
                            {parseFloat(rejectedQty) > 0 && (
                              <div>
                                <Label htmlFor="rejectionReason">
                                  Motivo da rejeicao
                                </Label>
                                <Textarea
                                  id="rejectionReason"
                                  value={rejectionReason}
                                  onChange={(e) =>
                                    setRejectionReason(e.target.value)
                                  }
                                  placeholder="Descreva o motivo da rejeicao"
                                />
                              </div>
                            )}
                            <div>
                              <Label htmlFor="acceptedBy">
                                Responsavel pelo aceite
                              </Label>
                              <Input
                                id="acceptedBy"
                                value={acceptedBy}
                                onChange={(e) => setAcceptedBy(e.target.value)}
                              />
                            </div>
                            <div>
                              <Label htmlFor="protocolNumber">
                                Numero do protocolo
                              </Label>
                              <Input
                                id="protocolNumber"
                                value={protocolNumber}
                                onChange={(e) =>
                                  setProtocolNumber(e.target.value)
                                }
                              />
                            </div>
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="outline"
                                onClick={() =>
                                  setShowAcceptanceDialog(null)
                                }
                              >
                                Cancelar
                              </Button>
                              <Button
                                onClick={() =>
                                  handleRegisterAcceptance(delivery.id)
                                }
                                disabled={accepting}
                              >
                                {accepting ? "Registrando..." : "Confirmar aceite"}
                              </Button>
                            </div>
                          </div>
                        </DialogContent>
                      </Dialog>
                    )}
                  </div>
                </div>
                {delivery.items.map((item) => (
                  <div
                    key={item.id}
                    className="mt-2 flex items-center justify-between border-t border-border/30 pt-2 text-xs"
                  >
                    <span className="text-muted-foreground">
                      {item.description}
                      {item.brand && ` - ${item.brand}`}
                    </span>
                    <span className="font-medium">
                      {item.deliveredQuantity.toLocaleString("pt-BR")}
                      {item.unit && ` ${item.unit}`}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Alertas */}
      {pendingCount > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
          <AlertTriangle className="h-4 w-4 text-warning" />
          <span className="text-muted-foreground">
            {pendingCount} entrega(s) aguardando aceite ou finalizacao
          </span>
        </div>
      )}
    </>
  );
}
