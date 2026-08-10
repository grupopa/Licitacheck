# Zero Data Entry Matrix

Este documento mapeia onde informações são herdadas entre domínios vs. onde são redigitadas desnecessariamente.

## Legenda
- ✅ **HERDADO** — Campo propagado automaticamente da origem
- ⚠️ **PARCIAL** — Parcialmente herdado, requer validação
- ❌ **REDIGITADO** — Campo solicitado novamente sem necessidade
- N/A — Não aplicável

---

## Opportunity → Proposal

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| Órgão (uasg, description) | Analysis | Proposal | ⚠️ PARCIAL | Partes da descrição copiadas, mas perfil copiado separadamente |
| Número do processo | Analysis | Proposal | ✅ HERDADO | Disponibilizado na criação |
| Items do Edital | EditalItem | ProposalItem | ⚠️ PARCIAL | Descrição herdada, preço recalculado |
| Modalidade | Analysis | Proposal | ✅ HERDADO | Presente no contexto |
| Data de sessão | OpportunityAgendaItem | Proposal | ✅ HERDADO | Via API |
| Valor estimado | OpportunityAssessment | Proposal | ✅ HERDADO | Via API |

**Ação**: Validar que ProposalItem descrições são espelhos de EditalItem

---

## Proposal → PostWinCase

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| OportunidadeId | Proposal | PostWinCase | ✅ HERDADO | Via API |
| Items adjudicados | ProposalItem | ExecutionItem | ⚠️ PARCIAL | Quantidade adjudicada ≠ quantidade proposta |
| Valor total | Proposal.totalValue | PostWinCase.wonValueCents | ⚠️ PARCIAL | Pode divergir (negociação) |
| Perfil da empresa | ProposalProfile | PostWinCase | N/A | Perfil separado |
| Órgão | Analysis | PostWinCase | ✅ HERDADO | Via nested select |

**Ação**: ExecutionItem.awardedQuantity deve vir da adjudicação, não da proposta

---

## PostWinCase → SupplyOrder

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| PostWinCaseId | PostWinCase | SupplyOrder | ✅ HERDADO | FK automático |
| Descrição do item | ExecutionItem | SupplyOrderItem | ⚠️ PARCIAL | Descrição copiada, marca não |
| Quantidade solicitada | N/A | SupplyOrderItem | ❌ REDIGITADO | Não há source padrão |
| Preço alvo | ExecutionItem | SupplyOrderItem.targetUnitPrice | ⚠️ PARCIAL | Preço do contrato pode ser diferente |

**Ação**: Propor que SupplyOrderItem.requestedQuantity seja sugerido de ExecutionItem.awardedQuantity

---

## SupplyOrder → PurchaseOrder

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| Descrição do item | SupplyOrderItem | PurchaseOrderItem | ⚠️ PARCIAL | Descrição copiada |
| Quantidade | SupplyOrderItem | PurchaseOrderItem | ⚠️ PARCIAL | Pode ser diferente (split purchase) |
| Fornecedor | N/A | PurchaseOrder | ❌ REDIGITADO | Sempre novo selection |
| Preço de compra | N/A | PurchaseOrderItem.unitCostCents | ❌ REDIGITADO | Sempre novo input |

**Ação**: WARNING — preço pode variar do alvo, é esperado. Quantidade deve refletir split real.

---

## PurchaseOrder → InboundReceipt

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| PurchaseOrderId | PurchaseOrder | InboundReceipt | ✅ HERDADO | FK automático |
| Descrição do item | PurchaseOrderItem | InboundReceiptItem | ✅ HERDADO | Via relation |
| Quantidade pedida | PurchaseOrderItem | InboundReceiptItem | ⚠️ SUGERIDO | Sugerido mas pode variar (recebimento parcial) |
| Fornecedor | PurchaseOrder | InboundReceipt | ✅ HERDADO | Via relation |

**Ação**: N/A — quantidade pode ser diferente (parcial real)

---

## ExecutionItem → ContractDelivery

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| Quantidade total | ExecutionItem.awardedQuantity | DeliveryItem | ⚠️ SUGERIDO | Máximo, pode entregar parcial |
| Preço unitário | ExecutionItem | DeliveryItem.unitValueCents | ✅ HERDADO | Do contrato |
| Descrição | ExecutionItem | DeliveryItem | ✅ HERDADO | Via relation |

**Ação**: OK — partial delivery é fluxo normal

---

## ContractDelivery → Acceptance

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| DeliveryId | ContractDelivery | Acceptance | ✅ HERDADO | FK automático |
| Quantidade entregue | DeliveryItem | Acceptance | ⚠️ SUGERIDO | Sugerido como máximo |
| Descrição | DeliveryItem | Acceptance | ✅ HERDADO | Via relation |

**Ação**: OK — partial acceptance é fluxo normal

---

## Acceptance → Invoice

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| Quantidade aceita | Acceptance | InvoiceItem | ⚠️ SUGERIDO | Máximo elegível |
| Preço unitário | DeliveryItem | InvoiceItem | ✅ HERDADO | Do contrato |
| Descrição | DeliveryItem | InvoiceItem | ✅ HERDADO | Via relation |

**Ação**: OK — billing balance validado pelo serviço

---

## Invoice → Receivable

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| InvoiceId | Invoice | Receivable | ✅ HERDADO | FK automático |
| Valor total | Invoice.totalCents | Receivable.totalCents | ✅ HERDADO | Automático |
| Due date | N/A | Receivable.dueDate | ❌ REDIGITADO | Sempre novo input |

**Ação**: WARNING — due date não tem source padrão, pode ser calculado de Invoice.issuedAt + prazo do órgão

---

## Receivable → Payment

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| ReceivableId | Receivable | Payment | ✅ HERDADO | FK automático |
| Valor outstanding | Receivable | Payment | ⚠️ SUGERIDO | Máximo para evitar overpayment |
| Valor receber | N/A | Payment.amountCents | ⚠️ PARCIAL | Sugerido do outstanding |

**Ação**: OK — serviço previne overpayment

---

## ExecutionItem ↔ Financial Result

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| Quantidade adjudicada | ExecutionItem | FinancialResult | ✅ HERDADO | Via query |
| Quantidade entregue | ExecutionItem | FinancialResult | ✅ HERDADO | Via aggregation |
| Quantidade aceita | ExecutionItem | FinancialResult | ✅ HERDADO | Via aggregation |
| Quantidade faturada | ExecutionItem | FinancialResult | ✅ HERDADO | Via aggregation |

**Ação**: N/A — service calcula

---

## PurchaseOrder ↔ Financial Result

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| Custo comprometido | PurchaseOrder.totalCents | FinancialResult | ✅ HERDADO | Via query |
| Custo real | PurchaseOrder.totalCents | FinancialResult | ✅ HERDADO | Via status filter |

**Ação**: N/A — service calcula

---

## SupplyOrder → Delivery (Balance)

| Campo | Origem | Destino | Status | Problema |
|-------|--------|---------|--------|----------|
| Quantidade solicitada | SupplyOrderItem | Delivery balance | ✅ HERDADO | Via query |
| Quantidade entregue | DeliveryItem | Delivery balance | ✅ HERDADO | Via aggregation |
| Quantidade aceita | Acceptance | Delivery balance | ✅ HERDADO | Via aggregation |

**Ação**: OK — balance calculado pelo serviço

---

## Summary: Gaps Identificados

### 1. Due Date para Receivable
**Problema**: Due date é sempre redigitado, não há source padrão.
**Solução Futura**: Calcular de `Invoice.issuedAt + prazo padrão do órgão` ou `Instrument.prazoPagamento`.

### 2. Billing Balance Display
**Problema**: Usuário não vê claramente quanto ainda pode faturar.
**Solução Futura**: Mostrar billing balance na UI de Acceptance/Delivery.

### 3. Supplier Selection
**Problema**: Sempre novo selection em PurchaseOrder.
**Solução Futura**: Sugerir fornecedores recentes ou preferidos.

### 4. Price Intelligence Feedback
**Problema**: Preço real de compra não retorna ao Price Intelligence.
**Solução Futura**: Registrar `PurchaseOrder.unitCostCents` como feedback.

---

## Campos Críticos para Zero Re-entry

| Campo | Primary Source | Should Auto-populate |
|-------|----------------|---------------------|
| Quantidade adjudicada | ProposalItem ou adjudicação real | ✅ SIM |
| Preço unitário do contrato | Instrument ou ExecutionItem | ✅ SIM |
| Descrição do item | ExecutionItem | ✅ SIM |
| Due date | Instrument.prazo ou calculation | ⚠️ PARCIAL |
| Custo de compra | PurchaseOrderItem | ⚠️ PARCIAL (feedback loop) |

---

## Validações Necessárias

1. **Elegibilidade para Faturar**: Acceptance deve ter `ACCEPTED` ou `PARTIALLY_ACCEPTED`
2. **Billing Balance**: `invoicedQuantity <= acceptedQuantity`
3. **Over-billing Prevention**: Serviço valida e retorna erro
4. **Over-delivery Prevention**: Serviço valida e retorna erro
5. **Over-payment Prevention**: Serviço valida e retorna erro

---

## Recommendations

### Short-term (UI Phase)
1. Mostrar billing balance elegível na UI de Acceptance
2. Sugerir due date baseado em Instrument ou órgão
3. Mostrar supplier price history ao criar PurchaseOrderItem

### Medium-term (Next Sprint)
1. Implementar `Instrument.prazoPagamentoDias`
2. Implementar `SupplierPriceHistory` consumption by Price Intelligence
3. Criar projection service `ProcurementOutcome` para feedback loop

### Long-term (AI Integration)
1. Auto-calcular preço-alvo baseado em histórico de margem real
2. Predizer fornecedores baseado em performance passada
3. Alertar quando margem real diverge da estimada
