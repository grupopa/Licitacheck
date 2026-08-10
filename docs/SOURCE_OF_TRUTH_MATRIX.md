# Source of Truth Matrix

Este documento define onde cada informação crítica do sistema reside e quem é o dono权威 (source of truth).

---

## Core Business Entities

| Informação | Source of Truth | Backup/Cache | Owner | Notes |
|------------|-----------------|--------------|-------|-------|
| Oportunidade (PNCP) | `RadarOpportunityIndex` | `Analysis` | Radar | Sincronizado do PNCP |
| Análise | `Analysis` | N/A | Opportunity | Created from Intake |
| Proposta | `Proposal` | N/A | Proposal | Created per Analysis |
| Caso de Execução | `PostWinCase` | N/A | Post-Win | Created from Opportunity |
| Fornecedor | `Supplier` | N/A | Procurement | Tenant-unique por CNPJ |
| Pedido de Compra | `PurchaseOrder` | N/A | Procurement | Created per case |

---

## Quantities — Chain of Custody

| Quantity | Source of Truth | Derived From | Validated By |
|----------|-----------------|--------------|--------------|
| **Quantidade Adjudicada** | `ExecutionItem.awardedQuantity` | `ProposalItem.quantity` | Manual confirmation |
| **Quantidade Solicitada** | `SupplyOrderItem.requestedQuantity` | User input | N/A |
| **Quantidade Comprada** | `PurchaseOrderItem.quantity` | User input | N/A |
| **Quantidade Recebida** | `PurchaseOrderItem.receivedQuantity` | `InboundReceiptItem.quantity` | Sum of receipts |
| **Quantidade Entregue** | `DeliveryItem.deliveredQuantity` | User input | `ExecutionItem.deliveredQuantity` |
| **Quantidade Aceita** | `Acceptance.acceptedQuantity` | User input | Sum of acceptances |
| **Quantidade Faturada** | `InvoiceItem.quantity` | User input | Sum of invoices ≤ accepted |

### Quantity Flow Validation

```
ProposalItem.quantity (PROPOSTA)
    ↓ (adjudicação)
ExecutionItem.awardedQuantity (EXECUÇÃO) ← Source of truth for baseline
    ↓ (ordem de fornecimento)
SupplyOrderItem.requestedQuantity
    ↓ (compra)
PurchaseOrderItem.quantity
    ↓ (recebimento)
PurchaseOrderItem.receivedQuantity (AGGREGATED)
    ↓ (entrega)
DeliveryItem.deliveredQuantity
    ↓ (aceite)
Acceptance.acceptedQuantity (AGGREGATED)
    ↓ (faturamento)
InvoiceItem.quantity (AGGREGATED) ≤ Acceptance.acceptedQuantity
```

---

## Financial Values

| Value | Source of Truth | Formula | Validation |
|-------|-----------------|---------|------------|
| **Valor Proposta** | `Proposal.totalValue` | SUM(ProposalItem.totalPrice) | Recalculado no backend |
| **Valor Ganho** | `PostWinCase.wonValueCents` | User input | N/A |
| **Valor Instrumento** | `Instrument.valueCents` | User input | ≤ PostWinCase.wonValueCents |
| **Preço Unitário Proposta** | `ProposalItem.unitPrice` | User input ou Pricing | Em centavos |
| **Preço Unitário Contrato** | `ExecutionItem.awardedUnitPrice` | Copy de ProposalItem | N/A |
| **Preço Unitário Compra** | `PurchaseOrderItem.unitCostCents` | User input | Em centavos |
| **Total Pedido Compra** | `PurchaseOrder.totalCents` | Calculado | SUM(items) + freight |
| **Valor Entrega** | `DeliveryItem.unitValueCents` | Copy de ExecutionItem | N/A |
| **Subtotal Fatura** | `Invoice.subtotalCents` | Calculado | SUM(items) |
| **Total Fatura** | `Invoice.totalCents` | Calculado | subtotal + tax - discount |
| **Valor Receber** | `Receivable.totalCents` | Copy de Invoice | N/A |
| **Valor Pago** | `Payment.amountCents` | User input | ≤ Receivable.outstanding |

---

## Margin Calculations

| Metric | Source of Truth | Formula |
|--------|-----------------|---------|
| **Receita Adjudicada** | `FinancialResultService` | SUM(ExecutionItem.awardedQuantity * awardedUnitPrice) |
| **Receita Faturada** | `FinancialResultService` | SUM(Invoice.totalCents) |
| **Receita Recebida** | `FinancialResultService` | SUM(Payment.amountCents) |
| **Custo Comprometido** | `FinancialResultService` | SUM(PurchaseOrder.totalCents) WHERE status != CANCELLED |
| **Custo Real** | `FinancialResultService` | SUM(PurchaseOrder.totalCents) WHERE status IN (RECEIVED, PARTIALLY_RECEIVED) + OperationalCost |
| **Lucro Estimado** | `FinancialResultService` | Receita Adjudicada - Custo Comprometido |
| **Lucro Real** | `FinancialResultService` | Receita Faturada - Custo Real |
| **Margem Estimada** | `FinancialResultService` | (Lucro Estimado / Receita Adjudicada) * 100 |
| **Margem Real** | `FinancialResultService` | (Lucro Real / Receita Faturada) * 100 |

---

## Status — Single Source

| Status | Source of Truth | Valid Transitions |
|--------|-----------------|------------------|
| Pipeline Oportunidade | `Analysis.pipelineStage` | Ver enum completo |
| Caso Execução | `PostWinCase.status` | DRAFT→ACTIVE→COMPLETED/CANCELLED |
| Instrumento | `Instrument.status` | DRAFT→ACTIVE→FULFILLED/CANCELLED/EXPIRED |
| Ordem de Fornecimento | `SupplyOrder.status` | DRAFT→ISSUED→PARTIAL→COMPLETED/CANCELLED |
| Pedido de Compra | `PurchaseOrder.status` | DRAFT→ORDERED→PARTIALLY_RECEIVED→RECEIVED/CANCELLED |
| Recebimento | `InboundReceipt.status` | DRAFT→CONFIRMED→VOID |
| Entrega | `ContractDelivery.status` | DRAFT→READY→IN_TRANSIT→DELIVERED→ACCEPTED/PARTIALLY_ACCEPTED/CANCELLED |
| Aceite | `Acceptance.status` | PENDING→ACCEPTED/PARTIALLY_ACCEPTED/REJECTED |
| Fatura | `Invoice.status` | DRAFT→ISSUED→CANCELLED/VOIDED |
| Recebível | `Receivable.status` | OPEN→PARTIALLY_PAID→PAID/OVERDUE/CANCELLED |
| Pagamento | `Payment.status` | PENDING→RECEIVED→REVERSED |

---

## Who Owns What

### User (Tenant)
- `User` é o root de tenant isolation
- Todos os business entities têm `userId` pointing to User
- Queries SEMPRE filtram por `userId`

### PostWinCase Aggregate
```
PostWinCase (root)
    ├── Instrument[]
    ├── ExecutionItem[]
    ├── SupplyOrder[]
    │   └── SupplyOrderItem[]
    ├── PurchaseOrder[]
    │   └── PurchaseOrderItem[]
    │       └── InboundReceipt[]
    │           └── InboundReceiptItem[]
    ├── ContractDelivery[]
    │   └── DeliveryItem[]
    │       └── Acceptance[]
    │           └── Invoice[]
    │               └── InvoiceItem[]
    │               └── Receivable[]
    │                   └── Payment[]
    └── OperationalCost[]
```

---

## Non-Business (System) Entities

| Entity | Source of Truth | Notes |
|--------|-----------------|-------|
| User Session | `UserSession` | Auth system |
| Notification | `UserNotification` | User-scoped |
| Radar Alert | `RadarSearchAlert` | User-scoped |
| Monitoring | `Monitoring` | User-scoped |
| Price Reference | `PriceReference` | User-scoped |
| Pricing Job | `PricingJob` | User-scoped |

---

## Global (Non-tenant-scoped)

| Entity | Source of Truth | Notes |
|--------|-----------------|-------|
| CatalogMaterial | PNCP/CATMAT | Reference data |
| CatalogServiceItem | PNCP/CATSER | Reference data |
| RadarOpportunityIndex | PNCP sync | Global index |
| HistoricalPriceRecord | Various sources | Global price DB |
| Plan | Admin config | Global |

---

## Aggregation Rules

### ExecutionItem Tracking
```sql
ExecutionItem.deliveredQuantity = SUM(DeliveryItem.deliveredQuantity) WHERE Delivery.status != CANCELLED
ExecutionItem.inboundReceivedQuantity = SUM(PurchaseOrderItem.receivedQuantity)
ExecutionItem.invoicedQuantity = SUM(InvoiceItem.quantity) WHERE Invoice.status != CANCELLED
```

### Receivable Status
```sql
Receivable.status = 
  CASE 
    WHEN paidCents >= totalCents THEN 'PAID'
    WHEN paidCents > 0 THEN 'PARTIALLY_PAID'
    WHEN NOW() > dueDate THEN 'OVERDUE'
    ELSE 'OPEN'
  END
```

### PurchaseOrder Committed vs Actual
```sql
committedCost = SUM(totalCents) WHERE status != 'CANCELLED'
actualCost = SUM(totalCents) WHERE status IN ('RECEIVED', 'PARTIALLY_RECEIVED')
```

---

## Data Integrity Rules

1. **ExecutionItem.awardedQuantity** só pode ser definido pelo dono do PostWinCase
2. **Invoice só pode ser criada** para Acceptance com status ACCEPTED ou PARTIALLY_ACCEPTED
3. **Payment não pode exceder** Receivable.outstandingCents
4. **InboundReceipt não pode exceder** PurchaseOrderItem.quantity
5. **DeliveryItem não pode exceder** ExecutionItem.awardedQuantity
6. **InvoiceItem.quantity** não pode exceder Acceptance.pendingQuantity

---

## Conflict Resolution

| Conflict | Resolution |
|----------|------------|
| ProposalItem vs ExecutionItem | ExecutionItem wins (adjudicação real) |
| Estimated vs Actual Cost | Actual wins para margem real |
| Multiple Invoices for same Acceptance | Todas válidas, soma validada |
| PurchaseOrder vs Delivery | Cada um tem seu próprio lifecycle |

---

## Audit Trail

| Event | Source of Truth |
|--------|-----------------|
| Proposal created | `Proposal.createdAt` |
| PostWin started | `PostWinCase.createdAt` |
| PO issued | `PurchaseOrder.orderedAt` |
| Item received | `InboundReceipt.confirmedAt` |
| Delivery made | `ContractDelivery.deliveredAt` |
| Acceptance registered | `Acceptance.createdAt` |
| Invoice issued | `Invoice.issuedAt` |
| Payment received | `Payment.receivedAt` |
| Margin calculated | `FinancialResultService` (computed, not persisted) |
