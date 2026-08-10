# Command Center Signal Catalog

Este documento cataloga todos os sinais de negócio que o sistema pode gerar para alimentar um futuro Command Center / Home Dashboard.

---

## Signal Categories

### 🔴 CRITICAL — Ação Imediata Necessária
### 🟡 ACTION_REQUIRED — Ação Necessária em Breve
### 🟠 IMPORTANT — Atenção Necessária
### 🔵 INFORMATIONAL — Para Conhecimento

---

## Domain: OPPORTUNITY

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `OPPORTUNITY_NEW` | INFORMATIONAL | Nova oportunidade encontrada | Analisar |
| `OPPORTUNITY_DEADLINE_APPROACHING` | ACTION_REQUIRED | < 3 dias para sessão | Verificar proposta |
| `OPPORTUNITY_DEADLINE_TODAY` | CRITICAL | Sessão hoje | Submeter proposta |
| `OPPORTUNITY_INCOMPLETE_PROPOSAL` | ACTION_REQUIRED | Proposta sem todos os itens | Completar |
| `OPPORTUNITY_RISK_DETECTED` | IMPORTANT | Risk score mudou | Revisar |
| `OPPORTUNITY_COMPETITION_CHANGED` | INFORMATIONAL | Novos concorrentes | Avaliar |

### Source
- `server/services/radar/`
- `server/services/analysis/`

---

## Domain: PROPOSAL

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `PROPOSAL_INCOMPLETE` | ACTION_REQUIRED | Itens sem preço | Preencher |
| `PROPOSAL_EXPIRING` | ACTION_REQUIRED | Validade próxima | Revisar |
| `PROPOSAL_NOT_SENT` | CRITICAL | Vencimento próximo + não enviada | Enviar |
| `PROPOSAL_SENT` | INFORMATIONAL | Confirmação de envio | - |

### Source
- `server/services/proposal/`

---

## Domain: POST-WIN

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `POSTWIN_NOT_STARTED` | ACTION_REQUIRED | Ganhou há > 7 dias, sem caso | Iniciar execução |
| `POSTWIN_INSTRUMENT_MISSING` | ACTION_REQUIRED | Caso sem instrumento | Cadastrar |
| `POSTWIN_COMPLETED` | INFORMATIONAL | Caso concluído | - |

### Source
- `server/services/postwin/post-win-case-service.ts`

---

## Domain: SUPPLY ORDER

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `SUPPLY_ORDER_PENDING` | ACTION_REQUIRED | Ordem emitida, sem PO | Emitir compra |
| `SUPPLY_ORDER_DEADLINE` | IMPORTANT | Prazo de entrega próximo | Acompanhar |
| `SUPPLY_ORDER_DELAYED` | CRITICAL | Prazo excedido | Investigar |

### Source
- `server/services/postwin/post-win-case-service.ts`

---

## Domain: PROCUREMENT

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `PROCUREMENT_PENDING_ORDER` | ACTION_REQUIRED | Item sem pedido | Criar PO |
| `PROCUREMENT_ORDER_SENT` | INFORMATIONAL | PO enviada | Aguardar entrega |
| `PROCUREMENT_SUPPLIER_DELAYED` | CRITICAL | Prazo de entrega excedido | Contatar fornecedor |
| `PROCUREMENT_SUPPLIER_ISSUE` | ACTION_REQUIRED | Problema reportado | Resolver |
| `PROCUREMENT_RECEIPT_PENDING` | ACTION_REQUIRED | PO aguardando recebimento | Registrar |
| `PROCUREMENT_PARTIAL_RECEIPT` | IMPORTANT | Recebimento parcial | Acompanhar |

### Source
- `server/services/postwin/purchase-order-service.ts`
- `server/services/postwin/inbound-receipt-service.ts`
- `server/services/postwin/supplier-service.ts`

---

## Domain: DELIVERY

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `DELIVERY_READY` | ACTION_REQUIRED | Item pronto para entrega | Entregar |
| `DELIVERY_IN_TRANSIT` | INFORMATIONAL | Em trânsito | Acompanhar |
| `DELIVERY_PENDING_ACCEPTANCE` | ACTION_REQUIRED | Aguardando aceite do órgão | Confirmar |
| `DELIVERY_ACCEPTED` | INFORMATIONAL | Aceite confirmado | - |
| `DELIVERY_PARTIALLY_ACCEPTED` | IMPORTANT | Aceite parcial | Faturar parcial |
| `DELIVERY_DELAYED` | CRITICAL | Prazo excedido | Investigar |
| `DELIVERY_REJECTED` | CRITICAL | Rejeitado pelo órgão | Corrigir |
| `DELIVERY_OVER_DELIVERED` | CRITICAL | Quantidade exceeds awarded | Revisar |

### Source
- `server/services/postwin/contract-delivery-service.ts`

---

## Domain: FINANCIAL

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `FINANCIAL_BILLING_ELIGIBLE` | ACTION_REQUIRED | Acceptance ACCEPTED, sem Invoice | Faturar |
| `FINANCIAL_OVER_BILLING` | CRITICAL | Tentativa de faturar mais que aceito | Corrigir |
| `FINANCIAL_INVOICE_PENDING` | ACTION_REQUIRED | Invoice ISSUED, sem Receivable | Criar título |
| `FINANCIAL_RECEIVABLE_OVERDUE` | CRITICAL | DueDate passed, not PAID | Cobrar |
| `FINANCIAL_RECEIVABLE_DUE_SOON` | ACTION_REQUIRED | < 5 dias para vencimento | Preparar cobrança |
| `FINANCIAL_PAYMENT_PENDING` | ACTION_REQUIRED | Receivable OPEN, sem Payment | Registrar |
| `FINANCIAL_PAYMENT_RECEIVED` | INFORMATIONAL | Novo pagamento | Confirmar |
| `FINANCIAL_OVER_PAYMENT` | CRITICAL | Tentativa de pagar mais que devido | Corrigir |
| `FINANCIAL_PAYMENT_REVERSED` | IMPORTANT | Estorno de pagamento | Investigar |
| `FINANCIAL_COST_EXCEEDS_ESTIMATE` | ACTION_REQUIRED | Actual cost > Committed cost | Revisar |
| `FINANCIAL_MARGIN_NEGATIVE` | CRITICAL | Margem real < 0 | Investigar |
| `FINANCIAL_MARGIN_BELOW_TARGET` | IMPORTANT | Margem real < 15% | Analisar |
| `FINANCIAL_MARGIM_IMPROVING` | INFORMATIONAL | Margem real > Estimada | Celebrar |

### Source
- `server/services/postwin/financial-service.ts`
- `server/services/postwin/financial-result-service.ts`

---

## Domain: SUPPLIER

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `SUPPLIER_NEW` | INFORMATIONAL | Novo fornecedor cadastrado | - |
| `SUPPLIER_DOC_EXPIRING` | ACTION_REQUIRED | CND expira em < 30 dias | Renovar |
| `SUPPLIER_DOC_EXPIRED` | CRITICAL | CND vencida | Excluir/Substituir |
| `SUPPLIER_PERFORMANCE_LOW` | IMPORTANT | Entregas com atraso recorrente | Avaliar |
| `SUPPLIER_PRICE_CHANGED` | INFORMATIONAL | Preço mudou | Atualizar |

### Source
- `server/services/postwin/supplier-service.ts`

---

## Domain: RADAR

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `RADAR_SYNC_ERROR` | CRITICAL | Erro na sincronização | Verificar |
| `RADAR_OPPORTUNITY_MATCH` | ACTION_REQUIRED | Nova oportunidade compatível | Analisar |
| `RADAR_PORTAL_STATUS_CHANGE` | INFORMATIONAL | Status mudou | Verificar |

### Source
- `server/services/radar/`

---

## Domain: DOCUMENT

### Signals

| Signal | Category | Trigger | Action |
|--------|----------|---------|--------|
| `DOCUMENT_EXPIRED` | CRITICAL | Documento vencido | Atualizar |
| `DOCUMENT_EXPIRING` | ACTION_REQUIRED | Vence em < 30 dias | Renovar |
| `DOCUMENT_MISSING` | ACTION_REQUIRED | Documento necessário não encontrado | Upload |
| `DOCUMENT_QUALIFICATION_RISK` | IMPORTANT | Qualificação em risco | Verificar |

### Source
- `server/services/analysis/`
- `server/services/certidoes/`

---

## Signal Interface

```typescript
interface CommandCenterSignal {
  id: string;
  domain: 'OPPORTUNITY' | 'PROPOSAL' | 'POSTWIN' | 'PROCUREMENT' | 'DELIVERY' | 'FINANCIAL' | 'SUPPLIER' | 'RADAR' | 'DOCUMENT';
  type: string;
  category: 'CRITICAL' | 'ACTION_REQUIRED' | 'IMPORTANT' | 'INFORMATIONAL';
  title: string;
  description: string;
  entityType: string;
  entityId: string;
  entityName: string;
  createdAt: Date;
  actionUrl?: string;
  metadata?: Record<string, unknown>;
}
```

---

## Priority Calculation

```typescript
function getSignalPriority(signal: CommandCenterSignal): number {
  const categoryWeight = {
    'CRITICAL': 100,
    'ACTION_REQUIRED': 75,
    'IMPORTANT': 50,
    'INFORMATIONAL': 25,
  };

  const recencyBonus = signal.createdAt > last24Hours ? 10 : 0;
  const financialBonus = signal.domain === 'FINANCIAL' ? 5 : 0;

  return categoryWeight[signal.category] + recencyBonus + financialBonus;
}
```

---

## Aggregation Rules

### Financial Signals
- Agrupar por `Receivable`
- Mostrar soma de `overdueCents`

### Delivery Signals
- Agrupar por `PostWinCase`
- Ordenar por data de vencimento

### Supplier Signals
- Agrupar por `Supplier`
- Priorizar documentos expirados

---

## Notification Channels

| Category | In-App | Email | WhatsApp |
|----------|--------|-------|----------|
| CRITICAL | ✅ Always | ✅ | ✅ |
| ACTION_REQUIRED | ✅ | ⚠️ Daily digest | ⚠️ Opt-in |
| IMPORTANT | ✅ | ❌ | ❌ |
| INFORMATIONAL | ✅ | ❌ | ❌ |

---

## Implementation Status

| Signal | Status | Service |
|--------|--------|---------|
| `FINANCIAL_RECEIVABLE_OVERDUE` | ✅ Implemented | `FinancialResultService` |
| `FINANCIAL_MARGIN_*` | ✅ Implemented | `FinancialResultService` |
| `FINANCIAL_BILLING_ELIGIBLE` | ✅ Implemented | `FinancialService` |
| `DELIVERY_*` | ✅ Implemented | `ContractDeliveryService` |
| `PROCUREMENT_*` | ⚠️ Partial | Need signal emit |
| `SUPPLIER_DOC_*` | ⚠️ Partial | Need service |
| `POSTWIN_NOT_STARTED` | ❌ Not implemented | Need cron job |

---

## Future Implementation

### Phase 1: Financial Signals (Done)
- Receivables overdue
- Margin alerts
- Billing eligibility

### Phase 2: Delivery Signals (Done)
- Acceptance status
- Delivery balance

### Phase 3: Procurement Signals
- PO status changes
- Supplier delays

### Phase 4: Intelligence
- Cross-domain correlation
- Predictive alerts

---

## Recommendations

1. **Criar SignalService** para централизовать emissão de sinais
2. **Agregar sinais** similar a ErrorBoundary
3. **Persistir sinais críticos** (CRITICAL, ACTION_REQUIRED)
4. **Implementar deduplicação** por entityId + type
5. **Adicionar SLA tracking** (tempo desde criação)
