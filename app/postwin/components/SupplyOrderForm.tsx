"use client";

import { useState } from "react";
import { Plus, Trash2, Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";

interface SupplyOrderFormProps {
  postWinCaseId: string;
  onClose: () => void;
  onSuccess: () => void;
}

interface OrderItem {
  description: string;
  unit: string;
  requestedQuantity: string;
  targetUnitPrice: string;
}

export function SupplyOrderForm({
  postWinCaseId,
  onClose,
  onSuccess,
}: SupplyOrderFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    orderNumber: "",
    orderDate: new Date().toISOString().split("T")[0],
    expectedDelivery: "",
    notes: "",
  });
  const [items, setItems] = useState<OrderItem[]>([
    { description: "", unit: "", requestedQuantity: "", targetUnitPrice: "" },
  ]);

  function addItem() {
    setItems([
      ...items,
      { description: "", unit: "", requestedQuantity: "", targetUnitPrice: "" },
    ]);
  }

  function removeItem(index: number) {
    setItems(items.filter((_, i) => i !== index));
  }

  function updateItem(
    index: number,
    field: keyof OrderItem,
    value: string
  ) {
    const newItems = [...items];
    newItems[index] = { ...newItems[index], [field]: value };
    setItems(newItems);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!formData.orderNumber.trim()) {
      toast.error("Número da ordem é obrigatório");
      return;
    }

    const validItems = items.filter(
      (item) => item.description.trim() && item.requestedQuantity
    );

    if (validItems.length === 0) {
      toast.error("Adicione pelo menos um item");
      return;
    }

    setSubmitting(true);
    try {
      // Create supply order
      const orderRes = await fetch("/api/postwin?action=supply-order", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postWinCaseId,
          orderNumber: formData.orderNumber,
          orderDate: new Date(formData.orderDate).toISOString(),
          expectedDelivery: formData.expectedDelivery
            ? new Date(formData.expectedDelivery).toISOString()
            : undefined,
          notes: formData.notes || undefined,
        }),
      });

      if (!orderRes.ok) {
        const error = await orderRes.json();
        toast.error(error.error || "Erro ao criar ordem");
        return;
      }

      const orderData = await orderRes.json();

      // Add items to the supply order
      for (const item of validItems) {
        const itemRes = await fetch("/api/postwin?action=supply-order-item", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            supplyOrderId: orderData.id,
            description: item.description,
            unit: item.unit || undefined,
            requestedQuantity: parseFloat(item.requestedQuantity),
            targetUnitPrice: item.targetUnitPrice
              ? parseFloat(item.targetUnitPrice)
              : undefined,
          }),
        });

        if (!itemRes.ok) {
          console.error("Error adding item:", await itemRes.json());
        }
      }

      toast.success("Supply Order criada com sucesso");
      onSuccess();
    } catch (error) {
      toast.error("Erro ao criar supply order");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nova Supply Order</DialogTitle>
          <DialogDescription>
            Crie uma ordem de fornecimento para solicitar produtos ou serviços.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Order info */}
          <div className="space-y-4">
            <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">
              Dados da Ordem
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="orderNumber">Número da OS *</Label>
                <Input
                  id="orderNumber"
                  value={formData.orderNumber}
                  onChange={(e) =>
                    setFormData({ ...formData, orderNumber: e.target.value })
                  }
                  placeholder="Ex: OS-001/2024"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="orderDate">Data</Label>
                <Input
                  id="orderDate"
                  type="date"
                  value={formData.orderDate}
                  onChange={(e) =>
                    setFormData({ ...formData, orderDate: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="expectedDelivery">Previsão de entrega</Label>
              <Input
                id="expectedDelivery"
                type="date"
                value={formData.expectedDelivery}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    expectedDelivery: e.target.value,
                  })
                }
              />
            </div>
          </div>

          {/* Items */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground uppercase tracking-wide">
                Itens
              </h3>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={addItem}
              >
                <Plus className="h-4 w-4" />
                Adicionar item
              </Button>
            </div>

            <div className="space-y-3">
              {items.map((item, index) => (
                <div
                  key={index}
                  className="relative rounded-lg border border-border/50 bg-muted/30 p-4"
                >
                  <div className="absolute right-2 top-2">
                    {items.length > 1 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                        onClick={() => removeItem(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-2">
                      <Label htmlFor={`item-desc-${index}`}>
                        Descrição *
                      </Label>
                      <Input
                        id={`item-desc-${index}`}
                        value={item.description}
                        onChange={(e) =>
                          updateItem(index, "description", e.target.value)
                        }
                        placeholder="Nome do produto ou serviço"
                      />
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-2">
                        <Label htmlFor={`item-unit-${index}`}>Unit.</Label>
                        <Input
                          id={`item-unit-${index}`}
                          value={item.unit}
                          onChange={(e) =>
                            updateItem(index, "unit", e.target.value)
                          }
                          placeholder="Ex: UN, KG"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`item-qty-${index}`}>
                          Qtd. *
                        </Label>
                        <Input
                          id={`item-qty-${index}`}
                          type="number"
                          min="0"
                          step="any"
                          value={item.requestedQuantity}
                          onChange={(e) =>
                            updateItem(index, "requestedQuantity", e.target.value)
                          }
                          placeholder="0"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor={`item-price-${index}`}>
                          Preço unit.
                        </Label>
                        <Input
                          id={`item-price-${index}`}
                          type="number"
                          step="0.01"
                          value={item.targetUnitPrice}
                          onChange={(e) =>
                            updateItem(index, "targetUnitPrice", e.target.value)
                          }
                          placeholder="0,00"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes">Observações</Label>
            <textarea
              id="notes"
              value={formData.notes}
              onChange={(e) =>
                setFormData({ ...formData, notes: e.target.value })
              }
              placeholder="Observações adicionais..."
              className="flex min-h-[80px] w-full rounded-xl border border-border bg-card px-3.5 py-2 text-sm text-foreground outline-none transition placeholder:text-muted-foreground focus:border-primary focus:ring-1 focus:ring-ring"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Salvando..." : "Criar Supply Order"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
