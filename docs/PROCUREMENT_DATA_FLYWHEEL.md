# Procurement Data Flywheel

Este documento mapeia o ciclo de feedback de dados operacionais que podem alimentar inteligência de negócios futura.

---

## Concept

O **Procurement Data Flywheel** é o ciclo onde dados operacionais reais (preços, prazos, qualidade) retornam ao sistema para melhorar decisões futuras.

```
┌─────────────────────────────────────────────────────────────────┐
│                         PRE-SALE                                │
│   RADAR → OPPORTUNITY → ANALYSIS → DECISION → PROPOSAL          │
└─────────────────────────────────────────────────────────────────┘
                              ↑
                              │ Dados do flywheel
                              │ (feedback)
                              │
┌─────────────────────────────────────────────────────────────────┐
│                        POST-SALE                                 │
│   EXECUTION → PROCUREMENT → RECEIPT → DELIVERY → ACCEPTANCE      │
│       ↓                                                        │
│   INVOICE → RECEIVABLE → PAYMENT → MARGIN                       │
└─────────────────────────────────────────────────────────────────┘
                              ↑
                              │ Outcomes
                              │ (data)
```

---

## Data Points Collected

### At Each Stage

| Stage | Data Points |
|-------|-------------|
| **Proposal** | Preço proposto, margem estimada, quantidade |
| **Purchase Order** | Preço real pago, fornecedor, prazo, quantidade |
| **Inbound Receipt** | Data real de entrega, quantidade aceita/rejeitada |
| **Contract Delivery** | Data entrega real, prazo vs estimado |
| **Acceptance** | Quantidade aceita, data, rejeições |
| **Invoice** | Valor faturado, prazo pago |
| **Payment** | Valor recebido, data, atrasos |
| **Financial Result** | Margem real vs estimada, lucratividade |

---

## Flywheel Loops

### Loop 1: Price Intelligence

```
Proposal (preço proposto)
    ↓
PurchaseOrder (preço real pago)
    ↓
HistoricalPriceRecord (histórico)
    ↓
PriceReference / PriceSuggestionGroup (sugestão)
    ↓
Future Proposal (preço otimizado)
```

**Data Captured:**
- `PurchaseOrderItem.unitCostCents`
- `Supplier.id`
- `PurchaseOrder.orderedAt`
- `SupplierPriceHistory`

**Action Required:**
- Consumir `PurchaseOrderItem` → `SupplierPriceHistory`
- Usar em `PricingEngine` para melhores sugestões

### Loop 2: Supplier Performance

```
PurchaseOrder
    ↓
InboundReceipt (on-time? quantity matches?)
    ↓
Supplier.avgDeliveryDays, avgQualityScore
    ↓
Supplier scoring in Purchase Order creation
    ↓
Better supplier selection
```

**Data Captured:**
- `InboundReceipt.confirmedAt - PurchaseOrder.orderedAt`
- `InboundReceiptItem.quantity vs PurchaseOrderItem.quantity`
- Rejection rate

**Metrics:**
- Delivery reliability %
- Price competitiveness
- Quality score
- Response time

### Loop 3: Margin Feedback

```
Proposal (margem estimada)
    ↓
PurchaseOrder (custo real)
    ↓
OperationalCost (custos adicionais)
    ↓
Invoice (receita real)
    ↓
FinancialResult (margem real)
    ↓
Margin variance analysis
    ↓
Better cost estimation
```

**Data Captured:**
- `actualMarginPercent`
- `estimatedMarginPercent - actualMarginPercent`
- Cost categories breakdown

### Loop 4: Category Intelligence

```
Opportunity (categoria, órgão)
    ↓
Proposal (quantidade, preço)
    ↓
PurchaseOrder (fornecedor, preço)
    ↓
FinancialResult (margem por categoria)
    ↓
Category profitability
    ↓
Future opportunity scoring
```

**Data Captured:**
- Category (via Analysis/Opportunity)
- Orgão
- Margem real
- Prazo real

### Loop 5: Timeline Intelligence

```
Opportunity (prazo proposto)
    ↓
SupplyOrder (prazo solicitado)
    ↓
PurchaseOrder (prazo confirmado)
    ↓
InboundReceipt (prazo real)
    ↓
ContractDelivery (prazo entrega)
    ↓
Acceptance (prazo aceite)
    ↓
Timeline benchmarks
```

**Data Captured:**
- Real lead time by supplier
- Delay patterns by category
- Orgão acceptance pace

---

## Data Schema Requirements

### ActualProcurementOutcome (Projection)

```typescript
interface ActualProcurementOutcome {
  postWinCaseId: string;
  executionItemId: string;

  // Original proposal data
  estimatedUnitCostCents: number;
  estimatedQuantity: number;
  estimatedMargin: number;

  // Actual procurement
  supplierId: string;
  actualUnitCostCents: number;
  actualQuantity: number;
  orderDate: Date;
  expectedDeliveryDate: Date;
  actualDeliveryDate: Date;

  // Fulfillment
  deliveredQuantity: number;
  acceptedQuantity: number;
  rejectedQuantity: number;

  // Financial
  invoicedAmountCents: number;
  paidAmountCents: number;
  paymentDate: Date;

  // Calculated
  actualMargin: number;
  marginDiff: number;
  deliveryDays: number;
  delayDays: number;

  // Enrichment
  category?: string;
  orgao?: string;
}
```

### SupplierPerformanceScore

```typescript
interface SupplierPerformanceScore {
  supplierId: string;

  // Aggregate metrics
  totalOrders: number;
  totalValueCents: number;
  avgUnitCostCents: number;

  // Delivery
  avgDeliveryDays: number;
  onTimeRate: number; // percentage
  delayCount: number;

  // Quality
  avgAcceptanceRate: number; // accepted / delivered
  rejectionCount: number;

  // Price
  priceCompetitiveness: number; // vs market avg

  // Recency
  lastOrderDate: Date;
  lastDeliveryDate: Date;
}
```

---

## Implementation Roadmap

### Phase 1: Enable Data Capture (Done)

- [x] PurchaseOrder stores actual costs
- [x] SupplierPriceHistory records prices
- [x] FinancialResultService calculates margins
- [x] Delivery tracks actual vs expected

### Phase 2: Enable Aggregation (Next Sprint)

- [ ] SupplierPerformanceService aggregates metrics
- [ ] CategoryMarginService aggregates by category
- [ ] TimelineBenchmarkService tracks lead times

### Phase 3: Enable Consumption (Future)

- [ ] PricingEngine uses supplier history
- [ ] Supplier selector prioritizes top performers
- [ ] Opportunity scoring considers category margins

---

## Current Gaps

### Gap 1: Supplier Price History Not Consumed
**Problem:** `SupplierPriceHistory` exists but isn't used in pricing.
**Action:** Create `SupplierPriceService.getLatestPrice(supplierId, catmatCode)`

### Gap 2: Margin Feedback Not Stored
**Problem:** FinancialResult is computed, not persisted.
**Action:** Create `MarginSnapshot` table or projection view

### Gap 3: Category Not Linked
**Problem:** Category from Opportunity isn't propagated to execution.
**Action:** Link `ExecutionItem.category` from `Analysis.objeto`

### Gap 4: Timeline Not Tracked
**Problem:** No standard way to track lead times.
**Action:** Add `expectedDeliveryDate` to PurchaseOrder, compare with `InboundReceipt.confirmedAt`

---

## Query Examples

### Supplier Price History

```sql
SELECT
  supplier_id,
  catmat_code,
  AVG(unit_cost_cents) as avg_price,
  MIN(unit_cost_cents) as min_price,
  MAX(unit_cost_cents) as max_price,
  COUNT(*) as order_count
FROM supplier_price_history
WHERE user_id = $1
GROUP BY supplier_id, catmat_code
ORDER BY order_count DESC;
```

### Category Margin Analysis

```sql
SELECT
  e.category,
  SUM(i.awarded_quantity * i.awarded_unit_price) as awarded_revenue,
  SUM(f.actual_cost_cents) as actual_cost,
  SUM(f.actual_profit_cents) as actual_profit,
  CASE
    WHEN SUM(f.invoiced_revenue_cents) > 0
    THEN SUM(f.actual_profit_cents) * 100.0 / SUM(f.invoiced_revenue_cents)
    ELSE 0
  END as margin_percent
FROM execution_item e
JOIN financial_result f ON f.execution_item_id = e.id
WHERE e.post_win_case_id IN (SELECT id FROM post_win_case WHERE user_id = $1)
GROUP BY e.category
ORDER BY margin_percent DESC;
```

### Supplier On-Time Rate

```sql
SELECT
  s.id,
  s.name,
  COUNT(po.id) as total_orders,
  SUM(CASE
    WHEN ir.confirmed_at <= po.expected_delivery_at THEN 1
    ELSE 0
  END) as on_time,
  SUM(CASE
    WHEN ir.confirmed_at <= po.expected_delivery_at THEN 1
    ELSE 0
  END) * 100.0 / COUNT(po.id) as on_time_rate
FROM supplier s
JOIN purchase_order po ON po.supplier_id = s.id
JOIN inbound_receipt ir ON ir.purchase_order_id = po.id
WHERE s.user_id = $1
GROUP BY s.id, s.name
ORDER BY on_time_rate ASC;
```

---

## Recommendations

### Immediate (This Sprint)
1. Create `SupplierPerformanceService.getScore(supplierId)`
2. Show "historico de preços" when selecting supplier
3. Add "Supplier" filter to PurchaseOrderList

### Short-term (Next Month)
1. Create `MarginSnapshot` for trend analysis
2. Add category to ExecutionItem
3. Build category profitability dashboard

### Long-term (Next Quarter)
1. Integrate supplier scores into PO creation flow
2. Add "margin vs estimate" to Command Center
3. Create supplier recommendation engine

---

## Success Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Price accuracy | > 90% within 10% of actual | `abs(estimated - actual) / actual < 0.1` |
| Supplier reliability | > 80% on-time | `on_time / total > 0.8` |
| Margin accuracy | > 80% within 5% of estimate | `abs(est_margin - act_margin) < 5` |
| Category coverage | > 70% categorized | `categorized / total_execution_items > 0.7` |

---

## Future State

When fully implemented, the flywheel will enable:

1. **Smart Pricing**: "Fornecedores similares cobraram R$X nos últimos 6 meses"
2. **Supplier Recommendations**: "Este fornecedor tem 95% de pontualidade"
3. **Margin Forecasting**: "Categoria X tem margem média de 18%, risco de 12%"
4. **Timeline Prediction**: "Prazo médio de entrega: 15 dias, sugerimos pedir em..."
5. **Opportunity Scoring**: "Processos neste órgão tiveram margem média de 20%"
