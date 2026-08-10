# Product Language Glossary

Este documento define a terminologia interna (técnica) e externa (usuário) do LicitaCheck.

---

## Design Principles

1. **Nunca expor IDs técnicos** na UI (exceto números de processo/contrato)
2. **Usar termos de domínio de negócio**, não técnicos
3. **Manter consistência** entre todos os módulos
4. **Priorizar clareza** sobre brevidade

---

## Core Entities

### Technical → User-Facing

| Technical Name | Internal Alias | User-Facing (PT-BR) | English UI |
|----------------|----------------|---------------------|------------|
| `PostWinCase` | Execução | **Execução** | Execution |
| `Instrument` | Contrato | **Instrumento** | Instrument |
| `ExecutionItem` | Item Base | **Item** | Item |
| `SupplyOrder` | Ordem Órgão | **Ordem de Fornecimento** | Supply Order |
| `SupplyOrderItem` | Item Ordem | **Item da Ordem** | Order Item |
| `Supplier` | Fornecedor | **Fornecedor** | Supplier |
| `PurchaseOrder` | Pedido Compra | **Pedido de Compra** | Purchase Order |
| `PurchaseOrderItem` | Item Pedido | **Item do Pedido** | PO Item |
| `InboundReceipt` | Recebimento | **Recebimento** | Receipt |
| `InboundReceiptItem` | Item Recebido | **Item Recebido** | Received Item |
| `ContractDelivery` | Entrega | **Entrega** | Delivery |
| `DeliveryItem` | Item Entregue | **Item Entregue** | Delivered Item |
| `Acceptance` | Aceite | **Aceite** | Acceptance |
| `Invoice` | Faturamento | **Faturamento** | Billing |
| `InvoiceItem` | Item NF | **Item da NF** | Invoice Item |
| `Receivable` | A Receber | **A Receber** | Receivable |
| `Payment` | Recebimento | **Recebimento Financeiro** | Payment |
| `OperationalCost` | Custo Op | **Custo Operacional** | Operational Cost |

---

## Status Labels

### PostWinCase Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `DRAFT` | Rascunho | Warning |
| `ACTIVE` | Ativa | Success |
| `COMPLETED` | Concluída | Success |
| `CANCELLED` | Cancelada | Destructive |

### Instrument Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `DRAFT` | Rascunho | Neutral |
| `ACTIVE` | Ativo | Success |
| `FULFILLED` | Cumprido | Success |
| `CANCELLED` | Cancelado | Destructive |
| `EXPIRED` | Expirado | Warning |

### Supply Order Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `DRAFT` | Rascunho | Neutral |
| `ISSUED` | Emitida | Info |
| `PARTIAL` | Parcial | Warning |
| `COMPLETED` | Completa | Success |
| `CANCELLED` | Cancelada | Destructive |

### Purchase Order Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `DRAFT` | Rascunho | Neutral |
| `ORDERED` | Enviado | Info |
| `PARTIALLY_RECEIVED` | Parcialmente Recebido | Warning |
| `RECEIVED` | Recebido | Success |
| `CANCELLED` | Cancelado | Destructive |

### Delivery Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `DRAFT` | Rascunho | Neutral |
| `READY` | Pronto | Info |
| `IN_TRANSIT` | Em Trânsito | Warning |
| `DELIVERED` | Entregue | Info |
| `ACCEPTED` | Aceito | Success |
| `PARTIALLY_ACCEPTED` | Parcialmente Aceito | Warning |
| `CANCELLED` | Cancelado | Destructive |

### Acceptance Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `PENDING` | Pendente | Warning |
| `ACCEPTED` | Aceito | Success |
| `PARTIALLY_ACCEPTED` | Parcial | Warning |
| `REJECTED` | Rejeitado | Destructive |

### Invoice Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `DRAFT` | Rascunho | Neutral |
| `ISSUED` | Emitida | Info |
| `CANCELLED` | Cancelada | Destructive |
| `VOIDED` | Nula | Destructive |

### Receivable Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `OPEN` | Aberto | Info |
| `PARTIALLY_PAID` | Parcial | Warning |
| `PAID` | Quitado | Success |
| `OVERDUE` | Vencido | Destructive |
| `CANCELLED` | Cancelado | Destructive |

### Payment Status

| Status | User-Facing | Badge Color |
|--------|-------------|-------------|
| `PENDING` | Pendente | Warning |
| `RECEIVED` | Recebido | Success |
| `REVERSED` | Estornado | Warning |

---

## Financial Terms

| Term | Definition |
|------|------------|
| **Faturado** | Receita emitida em NF |
| **Recebido** | Dinheiro efetivamente recebido |
| **A Receber** | Valor pendente de recebimento |
| **Vencido** | Valor em atraso |
| **Margem Estimada** | Margem baseada em custos comprometidos |
| **Margem Real** | Margem baseada em custos reais |
| **Custo Comprometido** | Valor total de POs ativas |
| **Custo Real** | Valor de POs recebidas + custos operacionais |

---

## Action Labels

| Action | User-Facing (PT-BR) | English |
|--------|-------------------|---------|
| Create | Criar | Create |
| Edit | Editar | Edit |
| Delete | Excluir | Delete |
| Cancel | Cancelar | Cancel |
| Issue | Emitir | Issue |
| Receive | Receber | Receive |
| Deliver | Entregar | Deliver |
| Accept | Aceitar | Accept |
| Reject | Rejeitar | Reject |
| Pay | Pagar | Pay |
| Reverse | Estornar | Reverse |
| View | Ver | View |
| Print | Imprimir | Print |
| Download | Baixar | Download |

---

## Form Labels

### Basic Info
| Field | Label | Placeholder |
|-------|-------|-------------|
| name | Nome | Ex: Contrato 001/2024 |
| description | Descrição | Ex: Fornecimento de materiais |
| quantity | Quantidade | Ex: 100 |
| unit | Unidade | Ex: UN, KG, M |
| unitPrice | Preço Unitário | Ex: R$ 50,00 |
| totalPrice | Valor Total | Calculado |

### Dates
| Field | Label | Placeholder |
|-------|-------|-------------|
| issuedAt | Data de Emissão | --/--/---- |
| dueDate | Vencimento | --/--/---- |
| deliveredAt | Data de Entrega | --/--/---- |
| receivedAt | Data de Recebimento | --/--/---- |
| acceptedAt | Data de Aceite | --/--/---- |

### Documents
| Field | Label | Placeholder |
|-------|-------|-------------|
| invoiceNumber | Número da NF | Ex: 12345 |
| series | Série | Ex: 1 |
| orderNumber | Número do Pedido | Ex: PO-2024-001 |
| deliveryNumber | Número da Entrega | Ex: ENT-001 |

---

## Navigation Terms

| Technical | User-Facing | Icon Suggestion |
|-----------|-------------|----------------|
| Radar | Radar | 🔍 |
| Opportunities | Oportunidades | 📋 |
| Proposals | Propostas | 📝 |
| PostWin Workspace | Execução | ⚡ |
| Suppliers | Fornecedores | 🏭 |
| Purchase Orders | Compras | 🛒 |
| Deliveries | Entregas | 🚚 |
| Financial | Financeiro | 💰 |

---

## Quantity Labels

| Term | Definition |
|------|------------|
| **Adjudicada** | Quantidade ganha no processo |
| **Solicitada** | Quantidade que o órgão pediu |
| **Comprada** | Quantidade comprada do fornecedor |
| **Recebida** | Quantidade efetivamente recebida |
| **Entregue** | Quantidade entregue ao órgão |
| **Aceita** | Quantidade aceita pelo órgão |
| **Faturada** | Quantidade que emitimos NF |
| **Pendente** | Quantidade restante |

---

## Error Messages

| Code | Message |
|------|---------|
| `INSUFFICIENT_BALANCE` | Quantidade excede saldo disponível |
| `OVER_RECEIPT` | Recebimento ultrapassa quantidade pedida |
| `OVER_DELIVERY` | Entrega ultrapassa quantidade adjudicada |
| `OVER_BILLING` | Faturamento ultrapassa quantidade aceita |
| `OVER_PAYMENT` | Pagamento ultrapassa valor a receber |
| `RESOURCE_NOT_FOUND` | Registro não encontrado |
| `FORBIDDEN` | Você não tem permissão |
| `DUPLICATE_INVOICE` | Esta NF já existe |

---

## Confirmation Dialogs

| Action | Title | Message |
|--------|-------|---------|
| Cancel PO | Cancelar Pedido? | Esta ação não pode ser desfeita. |
| Void Invoice | Estornar Fatura? | O valor voltará a constar como a receber. |
| Delete Delivery | Excluir Entrega? | Itens serão desalocados. |
| Reverse Payment | Estornar Pagamento? | O valor voltará a constar como pendente. |

---

## Empty States

| Context | Message |
|---------|---------|
| No Cases | Nenhuma execução iniciada |
| No Suppliers | Nenhum fornecedor cadastrado |
| No Purchase Orders | Nenhum pedido de compra |
| No Deliveries | Nenhuma entrega registrada |
| No Invoices | Nenhum faturamentoemitido |
| No Payments | Nenhum pagamento registrado |

---

## Tooltips

| Element | Tooltip |
|---------|---------|
| Billing Balance | Quantidade que ainda pode ser faturada |
| Committed Cost | Valor total de pedidos em aberto |
| Actual Cost | Valor de pedidos já recebidos |
| Margin Diff | Diferença entre margem real e estimada |

---

## Key Metrics Labels

| Metric | Short Label | Full Label |
|--------|-------------|------------|
| awardedRevenue | Ganho | Receita Adjudicada |
| invoicedRevenue | Faturado | Receita Faturada |
| receivedRevenue | Recebido | Valor Recebido |
| pendingPayment | A Receber | Pendente de Recebimento |
| actualProfit | Lucro | Lucro Real |
| actualMargin | Margem | Margem Real |

---

## Future UI Terms

### Command Center
| Signal | User-Facing | Priority |
|--------|-------------|----------|
| Billing Eligible | Pronto para Faturar | HIGH |
| Overdue Receivable | Vencido | CRITICAL |
| Pending Receipt | Aguardando Recebimento | MEDIUM |
| Delivery Due | Entrega Próxima | MEDIUM |

### Breadcrumb Example
```
Radar › Oportunidades › 12345/2024 › Execução › Compras › PO-001
```

---

## Implementation Notes

1. **Badge variants**: `success`, `warning`, `destructive`, `neutral`, `info`
2. **Status to badge**: Criar utilitário centralizado `getStatusBadge(status)`
3. **Currency format**: `Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })`
4. **Quantity format**: Sempre mostrar unidade (UN, KG, etc.)

---

## Next Steps

Este glossário será input para:
1. Design system tokens
2. i18n implementation
3. Component library
4. Global search indexing
