# LicitaCheck — End-to-End System Map

## Overview

LicitaCheck é uma plataforma de gestão completa de licitações públicas brasileiras, cobrindo todo o ciclo desde a descoberta de oportunidades até o resultado financeiro.

## End-to-End Flow

```
RADAR (Descoberta)
    ↓ Busca automática
OPPORTUNITY (Oportunidade)
    ↓ Análise
ANALYSIS (Análise)
    ↓ Decisão
PROPOSAL (Proposta)
    ↓ Resultado
POST-WIN CASE (Execução)
    ↓ Instrumentos
INSTRUMENT (Contrato/ARP)
    ↓
SUPPLY ORDER (Ordem de Fornecimento)
    ↓
SUPPLY ORDER ITEM (Item)
    ↓
PURCHASE ORDER (Pedido de Compra)
    ↓
PURCHASE ORDER ITEM (Item)
    ↓
INBOUND RECEIPT (Recebimento)
    ↓
CONTRACT DELIVERY (Entrega)
    ↓
DELIVERY ITEM (Item)
    ↓
ACCEPTANCE (Aceitação)
    ↓
INVOICE (Faturamento)
    ↓
INVOICE ITEM (Item)
    ↓
RECEIVABLE (A Receber)
    ↓
PAYMENT (Recebimento)
    ↓
FINANCIAL RESULT (Margem Real)
```

---

## Domain: DISCOVERY (Radar)

### Models
- `RadarOpportunityIndex` — Oportunidades indexadas do PNCP
- `RadarOpportunityItem` — Itens das oportunidades
- `RadarPreference` — Preferências de busca do usuário
- `RadarSearchCache` — Cache de resultados
- `RadarSearchLog` — Log de buscas
- `RadarSearchAlert` — Alertas salvos
- `Monitoring` — Monitoramento de portais
- `MonitoringEvent` — Eventos de monitoramento
- `OfficialGazetteMonitor` — Monitoramento de diários oficiais
- `OfficialGazettePublication` — Publicações encontradas

### Services
- `server/services/radar/` — Lógica de sincronização
- `server/services/matching/` — Matching de oportunidades

### APIs
- `GET/POST /api/radar/sync` — Sincronização
- `GET /api/radar/opportunity` — Busca oportunidade
- `GET /api/radar/org-intel` — Inteligência de órgão
- `POST /api/radar/import` — Importação de CNPJs

### UI
- `/app/radar/` — Interface do Radar

### Key Statuses
- `ProcessingStage`: BASIC → ENRICHING → ENRICHED → ANALYZED
- `PortalEnrichmentStatus`: NONE → PENDING → ENRICHED → CANDIDATE

### Source of Truth
- **Oportunidades PNCP**: `RadarOpportunityIndex`
- **Preferências**: `RadarPreference`

---

## Domain: OPPORTUNITY (Oportunidade)

### Models
- `Analysis` — Entidade principal de análise
- `OpportunityAssessment` — Avaliação de IA
- `CompanyCheck` — Verificação de empresa
- `PublicSourceCheck` — Checks externos (CEIS, CNEP, TCU)
- `OpportunityAgendaItem` — Eventos no calendário

### Services
- `server/services/analysis/` — Lógica de análise
- `server/services/decision/` — Decisões comerciais

### APIs
- `GET/POST /api/opportunities` — CRUD
- `GET /api/opportunities/[id]/ai-chat` — Chat de IA
- `PATCH /api/opportunities/[id]/pipeline-stage` — Pipeline
- `POST /api/opportunities/intake` — Intake PNCP

### UI
- `/app/opportunities/` — Interface de oportunidades
- `/app/opportunities/[id]/` — Detalhe de oportunidade

### Key Statuses
- `AnalysisStatus`: OPEN → PENDING_REVIEW → COMPLETED
- `OpportunityPipelineStage`: NOVA_OPORTUNIDADE → ... → GANHA → PERDIDA

### Dependencies
- **From Radar**: Oportunidade importada
- **To Proposal**: Proposal vinculada à Analysis

### Source of Truth
- **Análise**: `Analysis`
- **Decisão**: `OpportunityAssessment`

---

## Domain: PROPOSAL (Proposta)

### Models
- `Proposal` — Proposta comercial
- `ProposalItem` — Item da proposta
- `ProposalProfile` — Perfil da empresa para proposta
- `OpportunityBidProfile` — Configurações de automação

### Services
- `server/services/proposal/` — Geração de propostas
- `server/services/pricing/` — Engine de preços

### APIs
- `GET /api/proposals` — Lista propostas
- `PUT /api/opportunities/[id]/proposal` — Cria/atualiza proposta
- `POST /api/opportunities/[id]/proposal/generate` — Geração automática

### UI
- `/app/proposals/` — Interface de propostas

### Key Fields
- `totalValue` — Valor total (Int cents)
- `items[].unitPrice` — Preço unitário (Int cents)
- `items[].quantity` — Quantidade (Float)

### Dependencies
- **From Opportunity**: Análise e itens do edital
- **To PostWinCase**: Quantidade adjudicada (ExecutionItem.awardedQuantity)

### Source of Truth
- **Proposta**: `Proposal`

---

## Domain: POST-WIN EXECUTION (Execução Pós-Venda)

### Models
- `PostWinCase` — Caso de execução (root aggregate)
- `Instrument` — Contratos, ARP, Empenho, Ordens de Fornecimento
- `ExecutionItem` — Item adjudicado (baseline)

### Services
- `server/services/postwin/post-win-case-service.ts`

### APIs
- `GET/POST /api/postwin` — CRUD de casos
- `PUT /api/postwin?action=instrument` — Instrumentos
- `PUT /api/postwin?action=execution-item` — Itens

### UI
- `/app/postwin/` — Workspace de execução
- `components/PostWinCaseCard` — Card de caso
- `components/InstrumentList` — Lista de instrumentos

### Key Fields
- `wonValueCents` — Valor ganho (Int cents)

### Status Flow
```
DRAFT → ACTIVE → COMPLETED | CANCELLED
```

### Dependencies
- **From Proposal**: Quantidades adjudicadas
- **To SupplyOrder**: Gera ordens de fornecimento

### Source of Truth
- **Execução**: `PostWinCase`

---

## Domain: SUPPLY ORDER (Ordem de Fornecimento)

### Models
- `SupplyOrder` — Ordem de fornecimento
- `SupplyOrderItem` — Item da ordem

### Services
- `server/services/postwin/post-win-case-service.ts`

### APIs
- `PUT /api/postwin?action=supply-order` — Cria ordem
- `GET /api/postwin` — Lista ordens

### UI
- `components/SupplyOrderForm` — Formulário de criação

### Key Fields
- `requestedQuantity` — Quantidade solicitada (Decimal 15,4)
- `targetUnitPrice` — Preço alvo (Decimal 15,2)

### Status Flow
```
DRAFT → ISSUED → PARTIAL → COMPLETED | CANCELLED
```

### Dependencies
- **From PostWinCase**: PostWinCaseId
- **To PurchaseOrder**: Gera pedidos de compra

### Source of Truth
- **Ordem**: `SupplyOrder`

---

## Domain: PROCUREMENT (Compra)

### Models
- `Supplier` — Fornecedor
- `PurchaseOrder` — Pedido de compra
- `PurchaseOrderItem` — Item do pedido
- `SupplierPriceHistory` — Histórico de preços

### Services
- `server/services/postwin/supplier-service.ts`
- `server/services/postwin/purchase-order-service.ts`

### APIs
- `GET/POST /api/postwin/suppliers` — Fornecedores
- `GET/POST /api/postwin/purchase-orders` — Pedidos
- `GET/PUT/DELETE /api/postwin/purchase-orders/[id]`

### UI
- `components/PurchaseOrderList` (integrado ao workspace)

### Key Fields
- `subtotalCents`, `freightCents`, `totalCents` (Int)
- `unitCostCents`, `totalCostCents` (Int)

### Status Flow
```
DRAFT → ORDERED → PARTIALLY_RECEIVED → RECEIVED | CANCELLED
```

### Dependencies
- **From SupplyOrder**: Gera pedido a partir da ordem
- **To InboundReceipt**: Registra recebimento

### Source of Truth
- **Pedido**: `PurchaseOrder`

---

## Domain: INBOUND (Recebimento)

### Models
- `InboundReceipt` — Recebimento de fornecedor
- `InboundReceiptItem` — Item recebido

### Services
- `server/services/postwin/inbound-receipt-service.ts`

### APIs
- `GET/POST /api/postwin/inbound-receipts`
- `GET/DELETE /api/postwin/inbound-receipts/[id]`

### UI
- `components/InboundReceiptForm` (inline no workspace)

### Key Fields
- `quantity`, `acceptedQuantity`, `rejectedQuantity` (Decimal 15,4)

### Status Flow
```
DRAFT → CONFIRMED → VOID
```

### Validation
- **Over-receipt prevention**: `receivedQuantity <= orderedQuantity`

### Dependencies
- **From PurchaseOrder**: Vinculado ao pedido
- **Updates**: PurchaseOrderItem.receivedQuantity

### Source of Truth
- **Recebimento**: `InboundReceipt`

---

## Domain: DELIVERY (Entrega)

### Models
- `ContractDelivery` — Entrega ao órgão
- `DeliveryItem` — Item entregue

### Services
- `server/services/postwin/contract-delivery-service.ts`

### APIs
- `GET/POST /api/postwin/deliveries`
- `GET/PATCH/DELETE /api/postwin/deliveries/[id]`
- `GET /api/postwin/deliveries/balance`
- `GET /api/postwin/deliveries/execution-summary`

### UI
- `components/DeliveryList` — Lista de entregas
- `components/AcceptanceForm` — Formulário de aceite

### Key Fields
- `deliveredQuantity` (Decimal 15,4)
- `outboundFreightCents` (Int)
- `unitValueCents` (Int)

### Status Flow
```
DRAFT → READY → IN_TRANSIT → DELIVERED → ACCEPTED
                ↓                      ↓
           CANCELLED            PARTIALLY_ACCEPTED
```

### Dependencies
- **From SupplyOrder**: Quantidade solicitada
- **Updates**: ExecutionItem.deliveredQuantity
- **To Acceptance**: Registra aceite

### Source of Truth
- **Entrega**: `ContractDelivery`

---

## Domain: ACCEPTANCE (Aceitação)

### Models
- `Acceptance` — Registro de aceite

### Services
- `server/services/postwin/contract-delivery-service.ts`

### APIs
- `POST /api/postwin/acceptances`

### UI
- `components/AcceptanceForm` — Dentro de DeliveryList

### Key Fields
- `acceptedQuantity`, `rejectedQuantity` (Decimal 15,4)

### Status Flow
```
PENDING → ACCEPTED | PARTIALLY_ACCEPTED | REJECTED
```

### Dependencies
- **From Delivery**: Vinculado à entrega
- **Updates**: ExecutionItem.invoicedQuantity (eligibility)
- **To Invoice**: Elegível para faturar

### Source of Truth
- **Aceite**: `Acceptance`

---

## Domain: INVOICE (Faturamento)

### Models
- `Invoice` — Nota Fiscal
- `InvoiceItem` — Item da NF

### Services
- `server/services/postwin/financial-service.ts`

### APIs
- `GET/POST /api/postwin/invoices`
- `GET/PATCH/DELETE /api/postwin/invoices/[id]`

### UI
- `components/FinancialSummaryPanel` — Painel financeiro

### Key Fields
- `subtotalCents`, `taxCents`, `discountCents`, `totalCents` (Int)
- `quantity` (Decimal 15,4)
- `unitPriceCents`, `totalCents` (Int)

### Status Flow
```
DRAFT → ISSUED → CANCELLED | VOIDED
```

### Validation
- **Over-billing prevention**: `invoicedQuantity <= acceptedQuantity`
- **Elegibilidade**: Só aceita items com Acceptance ACCEPTED

### Dependencies
- **From Acceptance**: Registra aceite
- **Creates**: Receivable
- **Updates**: ExecutionItem.invoicedQuantity

### Source of Truth
- **Fatura**: `Invoice`

---

## Domain: RECEIVABLE (A Receber)

### Models
- `Receivable` — Título a receber

### Services
- `server/services/postwin/financial-service.ts`

### APIs
- `GET/POST /api/postwin/receivables`
- `GET/PATCH /api/postwin/receivables/[id]`

### UI
- `components/FinancialSummaryPanel` — Lista de recebíveis

### Key Fields
- `totalCents`, `paidCents`, `outstandingCents` (Int)

### Status Flow
```
OPEN → PARTIALLY_PAID → PAID
              ↓
         OVERDUE
              ↓
        CANCELLED
```

### Dependencies
- **From Invoice**: Criado para cada invoice
- **Updates**: Pagamentos reduzem outstandingCents

### Source of Truth
- **Recebível**: `Receivable`

---

## Domain: PAYMENT (Recebimento)

### Models
- `Payment` — Pagamento recebido

### Services
- `server/services/postwin/financial-service.ts`

### APIs
- `GET/POST /api/postwin/payments`
- `POST /api/postwin/payments/[id]/reverse`

### UI
- `components/FinancialSummaryPanel` — Lista de pagamentos

### Key Fields
- `amountCents` (Int)

### Status Flow
```
PENDING → RECEIVED → REVERSED
```

### Validation
- **Over-payment prevention**: `paidCents <= receivable.totalCents`

### Dependencies
- **From Receivable**: Vinculado ao título
- **Updates**: Receivable.paidCents, status

### Source of Truth
- **Pagamento**: `Payment`

---

## Domain: FINANCIAL RESULT (Resultado Financeiro)

### Services
- `server/services/postwin/financial-result-service.ts`

### APIs
- `GET /api/postwin/financial-summary`

### UI
- `components/FinancialSummaryPanel` — Painel completo

### Key Calculations

#### Revenue Layers
| Layer | Source | Formula |
|-------|--------|---------|
| Awarded Revenue | ExecutionItem | `awardedQuantity * awardedUnitPrice` |
| Accepted Revenue | Acceptance | `unitValueCents * acceptedQuantity` |
| Invoiced Revenue | Invoice | `sum(totalCents)` |
| Received Revenue | Payment | `sum(amountCents)` |

#### Cost Layers
| Layer | Source | Formula |
|-------|--------|---------|
| Committed Cost | PurchaseOrder | `sum(totalCents)` |
| Actual Cost | PO (RECEIVED) | `sum(totalCents)` + OperationalCost |

#### Profitability
| Metric | Formula |
|--------|---------|
| Estimated Profit | `Awarded Revenue - Committed Cost` |
| Actual Profit | `Invoiced/Accepted Revenue - Actual Cost` |
| Estimated Margin | `(Est Profit / Awarded) * 100` |
| Actual Margin | `(Actual Profit / Revenue) * 100` |

### Dependencies
- Agrega dados de todos os domínios acima

### Source of Truth
- **Cálculo**: `FinancialResultService` (não persiste)
- **Dados base**: Cada domínio respeitivo

---

## Domain: PRICING (Precificação)

### Models
- `EditalItem` — Item do edital
- `PriceReference` — Referência de preço
- `PriceSuggestionGroup` — Grupo de sugestões
- `BidPricingScenario` — Cenário de precificação
- `PricingJob` — Job de precificação
- `SupplierQuote` — Cotação de fornecedor

### Services
- `server/services/pricing/pricing-engine.ts`
- `server/services/pricing/pricing-calculator.ts`
- `server/services/pricing/cost-profile-service.ts`

### APIs
- `GET/POST /api/pricing/jobs`
- `GET/POST /api/pricing/items/[id]/scenario`
- `GET/POST /api/pricing/cost-profile`

### Key Formulas

```typescript
// Total Cost
totalCost = costBasis + freight + costBasis * (taxPercent + operationalPercent)

// Minimum Viable Price
minViable = totalCost / (1 - minMargin)

// Target Price
target = totalCost / (1 - targetMargin)

// Margin %
margin = ((price - cost) / price) * 100
```

### Source of Truth
- **Cenário**: `BidPricingScenario`

---

## Domain: OPERATIONAL COST (Custo Operacional)

### Models
- `OperationalCost` — Custo adicional

### Services
- `server/services/postwin/financial-service.ts`

### APIs
- `GET/POST /api/postwin/operational-costs`

### Categories
- FREIGHT_OUTBOUND
- INSURANCE
- INSTALLATION
- TRAVEL
- ART
- COMMISSION
- STORAGE
- FINANCIAL_COST
- TAX
- FEE
- OTHER

### Dependencies
- Adiciona ao `totalActualCostsCents` no FinancialResult

### Source of Truth
- **Custo**: `OperationalCost`

---

## Domain: NOTIFICATIONS (Notificações)

### Models
- `UserNotification` — Notificação in-app
- `NotificationQueue` — Fila de envio
- `NotificationLog` — Log de envio

### Services
- `server/services/notification/`

### APIs
- `GET /api/notifications`
- `PATCH /api/notifications/[id]`

---

## Status Architecture Summary

| Domain | Status Enum | States |
|--------|-------------|--------|
| PostWinCase | PostWinCaseStatus | DRAFT, ACTIVE, COMPLETED, CANCELLED |
| Instrument | InstrumentStatus | DRAFT, ACTIVE, FULFILLED, CANCELLED, EXPIRED |
| SupplyOrder | SupplyOrderStatus | DRAFT, ISSUED, PARTIAL, COMPLETED, CANCELLED |
| PurchaseOrder | PurchaseOrderStatus | DRAFT, ORDERED, PARTIALLY_RECEIVED, RECEIVED, CANCELLED |
| InboundReceipt | InboundReceiptStatus | DRAFT, CONFIRMED, VOID |
| ContractDelivery | DeliveryStatus | DRAFT, READY, IN_TRANSIT, DELIVERED, ACCEPTED, PARTIALLY_ACCEPTED, CANCELLED |
| Acceptance | AcceptanceStatus | PENDING, ACCEPTED, PARTIALLY_ACCEPTED, REJECTED |
| Invoice | InvoiceStatus | DRAFT, ISSUED, CANCELLED, VOIDED |
| Receivable | ReceivableStatus | OPEN, PARTIALLY_PAID, PAID, OVERDUE, CANCELLED |
| Payment | PaymentStatus | PENDING, RECEIVED, REVERSED |

---

## Financial Consistency

### Money Standard
- **TODOS**: Int (centavos)
- Exemplo: `10000 = R$ 100,00`

### Quantity Standard
- **Quantities**: Decimal(15,4)
- **Prices**: Int (cents) ou Decimal(15,2)
- **Total Values**: Int (cents)

---

## Navigation Classification

### PRIMARY NAVIGATION (Menu)
1. **Radar** — Descoberta de oportunidades
2. **Oportunidades** — Pipeline de análise
3. **Propostas** — Gestão de propostas
4. **Execução** — Pós-venda completo

### SECONDARY NAVIGATION (Sub-menus)
- Execução → Fornecedores
- Execução → Compras
- Execução → Entregas
- Execução → Financeiro

### CONTEXTUAL WORKSPACE
- PostWin Workspace (caso selecionado)
- Opportunity Workspace (proposta selecionada)

### HIDDEN SYSTEM DOMAIN
- Acceptance (inline no Delivery)
- OperationalCost (inline no Financial)
- InboundReceipt (inline no PurchaseOrder)

---

## Next: Global UI/UX Transformation

Este documento será input para o redesign completo da experiência visual e navegação do LicitaCheck.
