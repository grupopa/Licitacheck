# POST-WIN DOMAIN BLUEPRINT
## Modelo de Domínio para Execução Pós-Vitória em Licitações

---

## 1. BUSINESS REQUIREMENTS

### 1.1 Cenário Operacional

Após vencer uma licitação, a empresa precisa:

1. **Acompanhar o ciclo contratual** — da homologação até o fim do contrato
2. **Gerenciar compras** — solicitar itens aos fornecedores dentro do escopo contratado
3. **Coordenar entregas** — planejar e rastrear entregas aos órgãos públicos
4. **Controlar financeiro** — emitir notas fiscais, acompanhar pagamentos e calcular margens
5. **Operar em múltiplos níveis** — um contrato pode ter dezenas de empenhos, cada um com entregas parciais

### 1.2 Restrições de Escopo

**NÃO FAZEMOS:**
- Contabilidade geral
- Estoque avançado (WMS)
- Transporte (TMS)
- Folha de pagamento
- Emissão fiscal SEFAZ completa
- SPED
- Conciliação bancária completa
- ERP genérico

**FAZEMOS:**
- Controle operacional de contratos públicos
- Gestão de compras para execução contratual
- Rastreamento de entregas
- Faturamento e recebíveis
- Cálculo de margem real vs prevista

---

## 2. DOMAIN VOCABULARY

### 2.1 Termos Core

| Termo | Definição | Notas |
|-------|-----------|-------|
| **Oportunidade Ganha** | Licitação vencida, pronto para execução | Estado no Pipeline |
| **Contrato** | Instrumento legal que formaliza o compromisso | Pode ser Ata de Registro de Preço |
| **Empenho/Ordem** | Solicitação oficial do órgão para fornecimento | Vinculado ao contrato |
| **Ordem de Compra** | Pedido interno ao fornecedor | Pode haver múltiplos fornecedores |
| **Recebimento** | Chegada de mercadoria do fornecedor | Parcial ou total |
| **Entrega** | Envio de mercadoria ao órgão | Pode ser fracionada |
| **NF (Nota Fiscal)** | Documento fiscal | Controle de faturamento, não emissão |
| **Recebível** | Valor a receber do órgão | Pode ser parcelado |
| **Pagamento** | Valor efetivamente recebido | Evento financeiro |
| **Custo Operacional** | Despesa adicional (frete, instalação, etc) | Afeta margem real |

### 2.2 Hierarquia de Relacionamentos

```
Opportunity (GANHA)
  └── Contract (1:1)
        └── SupplyOrder (1:N) ← Empenho/Ordem do órgão
              └── OrderItem (1:N)
                    └── PurchaseOrder (1:N) ← Ordem ao fornecedor
                          └── PurchaseOrderItem (1:N)
                                └── GoodsReceipt (1:N) ← Recebimento do fornecedor
                                      └── SupplierDelivery (1:N) ← Entrega ao órgão
                                            └── DeliveryItem (1:N)
                                                  └── Invoice (1:N) ← NF
                                                        └── Receivable (1:N)
                                                              └── Payment (1:N)
```

---

## 3. EXISTING MODELS REUSED

### 3.1 Modelos Prisma Existentes

O domínio pós-vitória **reutiliza** os seguintes modelos:

| Modelo | Reutilização |
|--------|--------------|
| `User` | Tenant/owner de tudo |
| `Opportunity` | Oportunidade ganha (PipelineStage = GANHA) |
| `Agency` | Órgão público |
| `Proposal` | Proposta vencedora (dados de preços, itens) |
| `ProposalItem` | Itens originalmente contratados |
| `Product` | Catálogo de produtos |
| `BusinessProfile` | Perfil da empresa |

### 3.2 Campos Relevantes em Proposal

```prisma
// Da Proposal existente — valores originais
model Proposal {
  id
  userId
  opportunityId
  finalPrice        // Preço total proposto
  estimatedCost     // Custo estimado
  profitMargin      // Margem prevista
  winningPrice      // Preço vencedor (pode diferir se empate)
  // ... outros campos
}

// Da ProposalItem existente — itens originais
model ProposalItem {
  id
  proposalId
  productId
  quantity          // Quantidade contratada
  unitPrice         // Preço unitário proposto
  estimatedCost     // Custo unitário estimado
  // ...
}
```

---

## 4. ENTITY RELATIONSHIP MAP

### 4.1 Visão Conceitual

```
┌─────────────────────────────────────────────────────────────────┐
│                        OPPORTUNITY (GANHA)                       │
│  source: oportunidade vencedora no pipeline                      │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ 1:1
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                          CONTRACT                                │
│  - contractNumber (número do contrato/ata)                       │
│  - status (DRAFT → ACTIVE → COMPLETED → CANCELLED)              │
│  - totalValue (valor total contratado)                          │
│  - startDate / endDate                                          │
│  - contractType (CONTRACT | PRICE_REGISTRATION)                 │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ 1:N (um contrato pode ter N empenhos)
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                       SUPPLY_ORDER                               │
│  - orderNumber (número do empenho/ordem)                         │
│  - status (PENDING → CONFIRMED → PARTIAL → COMPLETED → CANCELLED)│
│  - totalValue                                                   │
│  - requestedAt (data do órgão)                                  │
│  - deliveryDeadline                                             │
│  - deliveryLocation                                             │
└─────────────────────────────────────────────────────────────────┘
                              │
            ┌─────────────────┼─────────────────┐
            │                 │                 │
            ▼                 ▼                 ▼
┌───────────────────┐ ┌───────────────────┐ ┌───────────────────┐
│    ORDER_ITEM     │ │    ORDER_ITEM     │ │    ORDER_ITEM     │
│   (Item Solicitado)│ │                   │ │                   │
│  - productId      │ │                   │ │                   │
│  - requestedQty  │ │                   │ │                   │
│  - unitPrice     │ │                   │ │                   │
└───────────────────┘ └───────────────────┘ └───────────────────┘
            │                 │                 │
            │                 │                 │
            ▼                 ▼                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                      PURCHASE_ORDER                              │
│  - supplierId                                                   │
│  - status (DRAFT → SENT → CONFIRMED → PARTIAL → RECEIVED)        │
│  - purchaseValue (valor pago ao fornecedor)                     │
│  - orderDate                                                    │
│  - expectedDelivery                                             │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ 1:N
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      GOODS_RECEIPT                               │
│  - receivedAt                                                   │
│  - receivedQty                                                  │
│  - notes / issues                                               │
│  - confirmed                                                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ 1:N
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    SUPPLIER_DELIVERY                             │
│  - status (PENDING → SHIPPED → DELIVERED → ACCEPTED → ISSUE)   │
│  - shippedAt                                                    │
│  - deliveredAt                                                   │
│  - acceptedAt                                                   │
│  - deliveryProofUrl (comprovante, foto, protocolo)              │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ 1:N
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                        INVOICE                                   │
│  - invoiceNumber                                                │
│  - series                                                       │
│  - issueDate                                                    │
│  - totalValue                                                   │
│  - status (PENDING → ISSUED → RECEIVED → RECONCILED)            │
│  - invoiceType (NFS-e | NF-e)                                   │
│  - xmlUrl / pdfUrl                                              │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ 1:N
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                        RECEIVABLE                                │
│  - invoiceId                                                    │
│  - expectedAmount                                              │
│  - dueDate                                                      │
│  - status (PENDING → PARTIAL → RECEIVED → OVERDUE)              │
│  - receivedAmount                                               │
│  - receivedAt                                                    │
└─────────────────────────────────────────────────────────────────┘
                              │
                              │ 1:N
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                          PAYMENT                                 │
│  - amount                                                       │
│  - paymentDate                                                  │
│  - paymentMethod                                               │
│  - reference (número do pagamento/boleto)                       │
└─────────────────────────────────────────────────────────────────┘
```

---

## 5. NEW MODELS REQUIRED

### 5.1 Core Entities

| Model | Propósito | Prioridade |
|-------|-----------|------------|
| `Contract` | Instrumento contratual (contrato ou ata) | **ALTA** |
| `SupplyOrder` | Empenho/Ordem de fornecimento do órgão | **ALTA** |
| `OrderItem` | Item solicitado em uma ordem | **ALTA** |
| `PurchaseOrder` | Ordem de compra ao fornecedor | **ALTA** |
| `PurchaseOrderItem` | Item no pedido ao fornecedor | **ALTA** |
| `GoodsReceipt` | Recebimento de mercadoria do fornecedor | **MÉDIA** |
| `SupplierDelivery` | Entrega ao órgão | **ALTA** |
| `DeliveryItem` | Item entregue | **MÉDIA** |
| `Invoice` | Nota fiscal (controle, não emissão) | **MÉDIA** |
| `Receivable` | Valor a receber | **ALTA** |
| `Payment` | Pagamento recebido | **MÉDIA** |
| `OperationalCost` | Custos adicionais | **MÉDIA** |

### 5.2 Modelos Secundários

| Model | Propósito | Prioridade |
|-------|-----------|------------|
| `Supplier` | Cadastro de fornecedores | **BAIXA** (pode usar Partner existente) |
| `DeliveryLocation` | Endereços de entrega | **BAIXA** (pode usar AgencyAddress) |
| `ContractDocument` | Documentos do contrato | **MÉDIA** (verificar storage existente) |

### 5.3 NÃO São Necessários Agora

| Model | Razão |
|-------|-------|
| `Inventory` | Estoque simples em memória é suficiente |
| `Shipping` | Tracking básico via Delivery.status |
| `TaxConfig` | Não faz emissão fiscal |
| `BankingAccount` | Pagamentos são informados, não integrados |
| `LedgerEntry` | Contabilidade fica no sistema do contador |

---

## 6. CONTRACT MODEL

### 6.1 Schema Conceitual

```
Contract
─────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
opportunityId       String?             (link com Opportunity)
contractNumber      String?             (número do contrato/ata)
contractType        ContractType        (CONTRACT | PRICE_REGISTRATION | FRAMEWORK_AGREEMENT)
status              ContractStatus      (DRAFT | PENDING_SIGNATURE | ACTIVE | COMPLETED | CANCELLED)
totalValue          Decimal?            (valor total contratado)
signedAt            DateTime?           (data de assinatura)
startDate           DateTime?
endDate             DateTime?
renewalType         RenewalType?        (NONE | AUTO | MANUAL)
autoRenewMonths     Int?
contractDocumentUrl String?
terms               String?             (condições especiais)
createdAt           DateTime            @default(now())
updatedAt           DateTime            @updatedAt

// Relations
opportunity         Opportunity?        @relation(...)
supplyOrders        SupplyOrder[]
documents           ContractDocument[]
─────────────────────────────────────────

ContractDocument
─────────────────────────────────────────
id                  String              @id @default(cuid())
contractId          String
documentType       DocumentType        (CONTRACT | ADDENDUM | ANNEX | CERTIFICATE)
title               String
fileUrl             String
uploadedAt          DateTime            @default(now())
─────────────────────────────────────────
```

### 6.2 Estado do Contrato (State Machine)

```
                    ┌──────────────┐
                    │    DRAFT     │ (criação inicial)
                    └──────┬───────┘
                           │ assinatura_concluida
                           ▼
                  ┌─────────────────┐
                  │ PENDING_SIGNATURE│ (aguardando assinatura)
                  └────────┬────────┘
                           │ contrato_assinado
                           ▼
                   ┌───────────────┐
                   │    ACTIVE     │◄────────────┐
                   └───────┬───────┘             │
                           │                     │
           ┌───────────────┼───────────────┐     │renewal_triggered
           │               │               │     │
           ▼               ▼               ▼     │
   ┌──────────────┐ ┌────────────┐ ┌──────────┐ │
   │ PARTIAL      │ │ COMPLETED  │ │CANCELLED │ │
   │ (execução)   │ │ (fim natural)│ └──────────┘ │
   └──────────────┘ └────────────┘               │
           │                                       │
           └───────────────────────────────────────┘
```

---

## 7. SUPPLY_ORDER / EMPENHO MODEL

### 7.1 Schema Conceitual

```
SupplyOrder (Empenho/Ordem de Fornecimento)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
contractId          String
orderNumber         String?             (número do empenho)
status              SupplyOrderStatus   (PENDING | CONFIRMED | PARTIAL | COMPLETED | CANCELLED)
totalValue          Decimal?            (valor total do empenho)
requestedAt         DateTime?           (quando o órgão solicitou)
expectedDeliveryAt  DateTime?
confirmedAt         DateTime?
notes               String?
createdAt           DateTime            @default(now())
updatedAt           DateTime            @updatedAt

// Relations
contract            Contract            @relation(...)
items               OrderItem[]
purchaseOrders      PurchaseOrder[]
────────────────────────────────────────────────────

OrderItem (Item do Empenho)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
supplyOrderId       String
proposalItemId      String?             (link com item original da proposta)
productId           String?
description         String?             (descrição do item)
requestedQty        Decimal             (quantidade solicitada)
deliveredQty        Decimal             @default(0) (total entregue)
invoicedQty         Decimal             @default(0) (total faturado)
unitPrice           Decimal?            (preço unitário do contrato)
createdAt           DateTime            @default(now())
updatedAt           DateTime            @updatedAt
────────────────────────────────────────────────────
```

### 7.2 State Machine — SupplyOrder

```
┌─────────┐  órgão_confirma  ┌────────────┐  itens_solicitados  ┌─────────┐
│ PENDING │────────────────►│ CONFIRMED  │───────────────────►│ PARTIAL │
└─────────┘                 └────────────┘                    └────┬────┘
                                                                    │
                         ┌────────────┐                              │
          todos_itens   │ COMPLETED  │◄─────────────────────────────┘
         entregues      └────────────┘         progresso_contínuo
              │
              │ cancelamento
              ▼
        ┌───────────┐
        │ CANCELLED │
        └───────────┘
```

---

## 8. PURCHASE_ORDER MODEL

### 8.1 Schema Conceitual

```
PurchaseOrder (Ordem de Compra ao Fornecedor)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
supplyOrderId       String?
supplierId          String              (fornecedor)
status              PurchaseOrderStatus (DRAFT | SENT | CONFIRMED | PARTIAL | RECEIVED | CANCELLED)
purchaseValue       Decimal?            (valor total pago ao fornecedor)
orderDate           DateTime?
expectedDeliveryAt  DateTime?
confirmedAt         DateTime?
notes               String?
createdAt           DateTime            @default(now())
updatedAt           DateTime            @updatedAt

// Relations
supplyOrder         SupplyOrder?        @relation(...)
supplier            Supplier            @relation(...)
items               PurchaseOrderItem[]
receipts            GoodsReceipt[]
────────────────────────────────────────────────────

PurchaseOrderItem
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
purchaseOrderId     String
productId           String?
orderItemId         String?             (link com OrderItem original)
description         String?
quantity            Decimal             (quantidade comprada)
unitCost            Decimal             (custo unitário real)
totalCost           Decimal             (computed: quantity * unitCost)
receivedQty         Decimal             @default(0)
────────────────────────────────────────────────────

Supplier (Simplificado — pode usar Partner existente)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
name                String
cnpj                String?
email               String?
phone               String?
address             String?
createdAt           DateTime            @default(now())
updatedAt           DateTime            @updatedAt
────────────────────────────────────────────────────
```

### 8.2 State Machine — PurchaseOrder

```
┌─────────┐  enviado_ao      ┌──────┐  fornecedor     ┌───────────┐
│  DRAFT  │──fornecedor──►│ SENT │──confirma──►│ CONFIRMED │
└─────────┘                └──────┘              └─────┬─────┘
                                                        │
    ┌───────────────────────────────────────────────────┼───────────┐
    │                                                   │           │
    ▼                                                   ▼           ▼
┌─────────┐  recebimento    ┌───────────┐           ┌─────────┐   │
│CANCELLED│  parcial        │  PARTIAL  │◄──────────│RECEIVED │   │
└─────────┘                 └─────┬─────┘           └─────────┘   │
                                 │                               │
                                 └───────────────────────────────┘
                                    recebimento_total
```

---

## 9. DELIVERY_MODEL

### 9.1 Schema Conceitual

```
GoodsReceipt (Recebimento do Fornecedor)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
purchaseOrderId      String
receivedAt          DateTime
receivedQty         Decimal
condition           ReceiptCondition    (GOOD | DAMAGED | PARTIAL)
notes               String?
confirmedBy         String?             (quem confirmou)
────────────────────────────────────────────────────

SupplierDelivery (Entrega ao Órgão)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
supplyOrderId       String
status              DeliveryStatus      (PENDING | SHIPPED | DELIVERED | ACCEPTED | ISSUE)
shippedAt           DateTime?
deliveredAt         DateTime?
acceptedAt          DateTime?
deliveryProofUrl    String?             (comprovante, foto, protocolo)
recipientName       String?
recipientDocument   String?
notes               String?
createdAt           DateTime            @default(now())
updatedAt           DateTime            @updatedAt

// Relations
supplyOrder         SupplyOrder        @relation(...)
items               DeliveryItem[]
documents           DeliveryDocument[]
────────────────────────────────────────────────────

DeliveryItem
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
supplierDeliveryId  String
orderItemId         String?             (link com item original)
productId           String?
description         String?
quantity            Decimal             (quantidade entregue)
acceptedQty         Decimal?             (quantidade aceita pelo órgão)
────────────────────────────────────────────────────
```

### 9.2 State Machine — SupplierDelivery

```
┌─────────┐  mercadoria    ┌─────────┐  saiu_para    ┌───────────┐
│ PENDING │──despachada──►│ SHIPPED │──entrega───►│ DELIVERED │
└─────────┘               └─────────┘              └─────┬─────┘
                                                        │
                              ┌──────────────────────────┼──────────────────┐
                              │                          │                  │
                              ▼                          ▼                  ▼
                       ┌───────────┐              ┌──────────┐      ┌───────┐
                       │ ACCEPTED  │              │REJECTED  │      │ ISSUE │
                       └───────────┘              └──────────┘      └───────┘
                              │
                              │ entrega_recusada
                              ▼
                         ┌──────────┐
                         │  ISSUE   │
                         └──────────┘
```

---

## 10. INVOICE_MODEL

### 10.1 Schema Conceitual

```
Invoice (Nota Fiscal — Controle)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
supplierDeliveryId  String?             (entrega relacionada)
invoiceNumber       String
series              String?
invoiceKey          String?             (chave NF-e)
issueDate           DateTime
totalValue          Decimal
status              InvoiceStatus       (PENDING | ISSUED | RECEIVED | RECONCILED | CANCELLED)
invoiceType         InvoiceType         (NFE | NFSE | OUTBOUND | INBOUND)
xmlUrl              String?             (storage para XML)
pdfUrl              String?             (storage para PDF)
notes               String?
createdAt           DateTime            @default(now())
updatedAt           DateTime            @updatedAt

// Relations
supplierDelivery    SupplierDelivery?   @relation(...)
receivables          Receivable[]
documents            InvoiceDocument[]
────────────────────────────────────────────────────

Receivable (Valor a Receber)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
invoiceId           String
expectedAmount      Decimal             (valor esperado)
dueDate             DateTime?
status              ReceivableStatus    (PENDING | PARTIAL | RECEIVED | OVERDUE | WRITTEN_OFF)
receivedAmount      Decimal             @default(0)
paidAt              DateTime?
notes               String?
createdAt           DateTime            @default(now())
updatedAt           DateTime            @updatedAt

// Relations
invoice             Invoice            @relation(...)
payments            Payment[]
────────────────────────────────────────────────────

Payment (Recebimento Efetivo)
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
receivableId        String
amount              Decimal             (valor recebido)
paymentDate         DateTime
paymentMethod       PaymentMethod?      (PIX | TRANSFER | BOLETO | CREDIT)
reference           String?             (número do pagamento)
notes               String?
createdAt           DateTime            @default(now())
────────────────────────────────────────────────────
```

### 10.2 State Machine — Receivable

```
┌─────────┐  vencimento    ┌─────────┐  recebimento    ┌───────────┐
│ PENDING │──alcançado───►│ OVERDUE │──parcial──────►│  PARTIAL  │
└─────────┘               └─────────┘                └─────┬─────┘
       │                                                    │
       │ recebimento_total    ┌────────────────────────────┘
       └──────►──────────────┘
              │
              ▼
        ┌───────────┐
        │ RECEIVED  │
        └───────────┘

        ┌───────────┐
        │WRITTEN_OFF│ (baixa manual)
        └───────────┘
```

---

## 11. COST & MARGIN MODEL

### 11.1 Origem dos Dados

| Métrica | Fonte | Cálculo |
|---------|-------|---------|
| **Margem Prevista** | `Proposal.profitMargin` | (winningPrice - estimatedCost) / winningPrice |
| **Custo Real de Compra** | `PurchaseOrderItem.totalCost` | Soma de todos os itens comprados |
| **Custo Operacional** | `OperationalCost` | Frete, instalação, deslocamento, etc |
| **Receita Faturada** | `Invoice.totalValue` | Soma de todas as NFs |
| **Receita Recebida** | `Payment.amount` | Soma de todos os pagamentos |

### 11.2 Schema Conceitual

```
OperationalCost
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
contractId          String?
supplyOrderId       String?
type                CostType            (FREIGHT | INSTALLATION | TRAVEL | INSURANCE | OTHER)
description         String
amount              Decimal
occurredAt          DateTime
receiptUrl          String?             (nota fiscal do custo)
createdAt           DateTime            @default(now())
────────────────────────────────────────────────────
```

### 11.3 Cálculo de Margem

```typescript
interface MarginCalculation {
  // Valores da proposta original
  estimatedCost: number;        // Proposta.estimatedCost
  winningPrice: number;         // Proposta.winningPrice
  predictedMargin: number;      // Proposta.profitMargin

  // Valores reais
  actualPurchaseCost: number;   // SUM(PurchaseOrderItem.totalCost)
  operationalCosts: number;     // SUM(OperationalCost.amount)
  totalCost: number;            // actualPurchaseCost + operationalCosts

  // Valores faturados
  invoicedAmount: number;       // SUM(Invoice.totalValue)
  receivedAmount: number;       // SUM(Payment.amount)

  // Métricas calculadas
  realMargin: number;           // (invoicedAmount - totalCost) / invoicedAmount
  expectedProfit: number;       // predictedMargin * winningPrice
  actualProfit: number;         // receivedAmount - totalCost
  pendingToInvoice: number;     // contractValue - invoicedAmount
  pendingToReceive: number;     // invoicedAmount - receivedAmount
}
```

---

## 12. SALDO (CONTRATOS, QUANTIDADES, FINANCEIRO)

### 12.1 Saldo Contratual

```typescript
async function getContractBalance(contractId: string) {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: {
      supplyOrders: {
        include: {
          items: {
            include: {
              purchaseOrders: {
                include: {
                  items: true
                }
              },
              deliveries: {
                include: {
                  items: true
                }
              },
              invoices: true
            }
          }
        }
      }
    }
  });

  return contract.supplyOrders.map(order => ({
    orderId: order.id,
    items: order.items.map(item => ({
      productId: item.productId,
      requestedQty: item.requestedQty,
      purchasedQty: sum(item.purchaseOrders.flatMap(p => p.items.map(i => i.quantity))),
      deliveredQty: item.deliveredQty,
      invoicedQty: item.invoicedQty,
      balance: {
        remainingToPurchase: item.requestedQty - purchasedQty,
        remainingToDeliver: item.requestedQty - deliveredQty,
        remainingToInvoice: item.requestedQty - invoicedQty
      }
    }))
  }));
}
```

### 12.2 Saldo Financeiro

```typescript
async function getFinancialBalance(contractId: string) {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: {
      supplyOrders: {
        include: {
          purchaseOrders: { include: { items: true }},
          invoices: { include: { receivables: { include: { payments: true }}}}
        }
      },
      operationalCosts: true
    }
  });

  const totalContracted = contract.totalValue;
  const totalPurchased = sum(contract.supplyOrders.flatMap(o =>
    o.purchaseOrders.flatMap(p => p.items.map(i => Number(i.totalCost)))
  ));
  const totalInvoiced = sum(contract.supplyOrders.flatMap(o =>
    o.invoices.map(i => Number(i.totalValue))
  ));
  const totalReceived = sum(contract.supplyOrders.flatMap(o =>
    o.invoices.flatMap(i => i.receivables.flatMap(r =>
      r.payments.map(p => Number(p.amount))
    ))
  ));
  const totalCosts = sum(contract.operationalCosts.map(c => Number(c.amount)));

  return {
    contracted: totalContracted,
    purchased: totalPurchased,
    operationalCosts: totalCosts,
    totalCost: totalPurchased + totalCosts,
    invoiced: totalInvoiced,
    received: totalReceived,
    pendingToInvoice: totalContracted - totalInvoiced,
    pendingToReceive: totalInvoiced - totalReceived,
    balance: {
      purchased: totalContracted - totalPurchased,
      invoiced: totalContracted - totalInvoiced,
      received: totalContracted - totalReceived
    }
  };
}
```

---

## 13. DOCUMENT_RELATIONSHIPS

### 13.1 Infraestrutura Existente

O projeto já possui storage para documentos? Verificar:
- `File` model existente?
- `Document` model?
- Integração com S3/Blob storage?

### 13.2 Abordagem Proposta

Se existir storage genérico, usar relacionamentospolimórficos:

```
Documentable (interface conceitual)
─────────────────────────────────────
| contractId  | opportunityId  | invoiceId  | deliveryId  |
──────────────────────────────────────────────────────────
| Sim         | Não            | Não        | Não         | → ContractDocument
| Não         | Não            | Sim        | Não         | → InvoiceDocument
| Não         | Não            | Não        | Sim         | → DeliveryDocument
──────────────────────────────────────────────────────────
```

Se não existir, usar tabela única com tipo:

```
Document
────────────────────────────────────────────────────
id                  String              @id @default(cuid())
userId              String              (tenant)
parentType          DocumentParentType  (CONTRACT | INVOICE | DELIVERY | OPPORTUNITY)
parentId            String
documentType        String              (CONTRACT | ADDENDUM | NF_XML | NF_PDF | PROOF | PROTOCOL | PHOTO)
title               String
fileUrl             String
uploadedAt          DateTime            @default(now())
────────────────────────────────────────────────────
```

### 13.3 Documentos por Contexto

| Contexto | Documentos Típicos |
|----------|-------------------|
| Contract | contrato.pdf, aditivo.pdf, ata.pdf, certidão.pdf |
| SupplyOrder | empenho.pdf, ordem_fornecimento.pdf |
| PurchaseOrder | pedido_compra.pdf, cotacao.pdf |
| Delivery | protocolo_recebimento.pdf, foto_entrega.pdf, comprovante.pdf |
| Invoice | nf_xml.xml, nf_pdf.pdf, danfe.pdf |
| Payment | comprovante_pagamento.pdf, boleto.pdf |

---

## 14. AUDIT/EVENT STRATEGY

### 14.1 Eventos Principais

| Evento | Quando Ocorre | Dados Importantes |
|--------|--------------|-------------------|
| `ORDER_CREATED` | Empenho criado | orderId, totalValue, itemCount |
| `ORDER_ITEM_REQUESTED` | Item solicitado | orderItemId, qty, unitPrice |
| `PURCHASE_CREATED` | Ordem de compra criada | purchaseId, supplierId, totalValue |
| `PURCHASE_CONFIRMED` | Fornecedor confirmou | purchaseId, confirmedAt |
| `GOODS_RECEIVED` | Mercadoria recebida | receiptId, qty, condition |
| `DELIVERY_SHIPPED` | Entrega despachada | deliveryId, carrier, tracking |
| `DELIVERY_COMPLETED` | Entrega concluída | deliveryId, deliveredAt |
| `DELIVERY_ACCEPTED` | Órgão aceitou | deliveryId, acceptedAt, acceptedQty |
| `INVOICE_REGISTERED` | NF registrada | invoiceId, value, key |
| `RECEIVABLE_CREATED` | Recebível gerado | receivableId, amount, dueDate |
| `PAYMENT_RECEIVED` | Pagamento recebido | paymentId, amount, method |
| `COST_ADDED` | Custo operacional adicionado | costId, type, amount |

### 14.2 Reaproveitar Audit Log Existente

Verificar se existe `AuditLog` ou `EventLog` no schema atual. Se sim, adicionar tipo de evento para pós-vitória.

---

## 15. API BOUNDARIES

### 15.1 Rotas Propostas

```
POST   /api/contracts                    Criar contrato
GET    /api/contracts                    Listar contratos
GET    /api/contracts/:id                Detalhe do contrato
PATCH  /api/contracts/:id                Atualizar contrato
DELETE /api/contracts/:id                Cancelar contrato

POST   /api/contracts/:id/documents      Upload documento
GET    /api/contracts/:id/balance        Saldo contratual
GET    /api/contracts/:id/financial      Saldo financeiro

POST   /api/supply-orders                Criar empenho
GET    /api/supply-orders                Listar empenhos
GET    /api/supply-orders/:id            Detalhe do empenho
PATCH  /api/supply-orders/:id            Atualizar empenho

POST   /api/purchase-orders              Criar ordem de compra
GET    /api/purchase-orders              Listar ordens de compra
GET    /api/purchase-orders/:id          Detalhe da ordem
PATCH  /api/purchase-orders/:id          Atualizar ordem

POST   /api/goods-receipts               Registrar recebimento
GET    /api/goods-receipts/:id           Detalhe do recebimento

POST   /api/deliveries                   Criar entrega
GET    /api/deliveries/:id               Detalhe da entrega
PATCH  /api/deliveries/:id               Atualizar entrega
POST   /api/deliveries/:id/accept        Aceitar entrega (órgão)

POST   /api/invoices                     Registrar NF
GET    /api/invoices/:id                 Detalhe da NF
GET    /api/invoices/:id/receivables     Recebíveis da NF

POST   /api/receivables                  Criar recebível
PATCH  /api/receivables/:id              Atualizar recebível

POST   /api/payments                     Registrar pagamento
GET    /api/payments/:id                  Detalhe do pagamento

POST   /api/operational-costs            Registrar custo
GET    /api/operational-costs            Listar custos
```

### 15.2 Permissões

| Rota | Permissão |
|------|-----------|
| POST/PATCH/DELETE contracts | `CONTRACT_MANAGE` |
| POST/PATCH/DELETE supply-orders | `ORDER_MANAGE` |
| POST/PATCH purchase-orders | `PURCHASE_MANAGE` |
| POST goods-receipts | `RECEIPT_CREATE` |
| POST/PATCH deliveries | `DELIVERY_MANAGE` |
| POST invoices | `INVOICE_REGISTER` |
| POST receivables | `RECEIVABLE_MANAGE` |
| POST payments | `PAYMENT_REGISTER` |

---

## 16. UI WORKSPACES

### 16.1 Páginas Necessárias

| Página | Propósito |
|--------|-----------|
| `/contracts` | Lista de contratos |
| `/contracts/[id]` | Detalhe do contrato |
| `/contracts/[id]/orders` | Empenhos do contrato |
| `/orders/[id]` | Detalhe do empenho |
| `/purchases` | Ordens de compra |
| `/purchases/[id]` | Detalhe da compra |
| `/deliveries` | Entregas |
| `/deliveries/[id]` | Detalhe da entrega |
| `/invoices` | Notas fiscais |
| `/invoices/[id]` | Detalhe da NF |
| `/financial` | Visão financeira |
| `/financial/balance` | Saldos |

### 16.2 Componentes Reutilizáveis

| Componente | Descrição |
|------------|-----------|
| `ContractStatusBadge` | Badge com estado do contrato |
| `OrderProgressBar` | Barra de progresso do empenho |
| `DeliveryTimeline` | Timeline de entregas |
| `InvoiceStatusChip` | Chip de status da NF |
| `MarginCard` | Card com métricas de margem |
| `BalanceTable` | Tabela de saldos |

---

## 17. COMMAND_CENTER INTEGRATION

### 17.1 Métricas Derivadas

O Command Center deve **agregar** dos modelos reais, não criar dados duplicados.

```typescript
// Métricas para Command Center

interface CommandCenterMetrics {
  // Operacional
  pendingOrders: number;           // SupplyOrder PENDING
  ordersAwaitingPurchase: number;  // SupplyOrder CONFIRMED sem PurchaseOrder
  pendingDeliveries: number;       // Delivery PENDING | SHIPPED
  deliveriesToday: number;         // Delivery.deliveredAt = hoje
  deliveriesThisWeek: number;      // Delivery.deliveredAt = esta semana

  // Financeiro
  pendingInvoicing: number;        // Deliveries ACCEPTED sem Invoice
  pendingReceivable: number;       // Receivable PENDING | OVERDUE
  amountToInvoice: number;         // Valor a faturar
  amountToReceive: number;         // Valor a receber
  overdueAmount: number;            // Valor vencido
  overdueDays: number;             // Dias em atraso

  // Margem
  expectedMargin: number;          // Margem prevista do contrato
  currentMargin: number;           // Margem real calculada
}
```

### 17.2 Ações do Command Center

| Ação | Destino |
|------|---------|
| "Fazer pedido ao fornecedor" | Criar PurchaseOrder |
| "Registrar entrega" | Criar Delivery |
| "Registrar NF" | Criar Invoice |
| "Registrar pagamento" | Criar Payment |
| "Ver entregas pendentes" | Lista de Deliveries |
| "Ver vencimentos" | Lista de Receivables |

---

## 18. IMPLEMENTATION SEQUENCE

### Fase 1: Foundation (Semana 1-2)
1. Criar migrations para `Contract`, `SupplyOrder`, `OrderItem`
2. Implementar CRUD básico
3. Criar página `/contracts`
4. Link Opportunity → Contract

### Fase 2: Purchase Flow (Semana 3-4)
1. Criar `PurchaseOrder`, `PurchaseOrderItem`, `Supplier`
2. Fluxo: SupplyOrder → PurchaseOrder
3. Página de compras
4. Registro de recebimento (GoodsReceipt)

### Fase 3: Delivery Flow (Semana 5-6)
1. Criar `SupplierDelivery`, `DeliveryItem`
2. Fluxo: GoodsReceipt → Delivery → Acceptance
3. Upload de comprovantes
4. Timeline de entregas

### Fase 4: Invoice & Receivable (Semana 7-8)
1. Criar `Invoice`, `Receivable`, `Payment`
2. Fluxo: Delivery → Invoice → Receivable → Payment
3. Registro de NFs
4. Acompanhamento de recebíveis

### Fase 5: Financial (Semana 9-10)
1. Criar `OperationalCost`
2. Cálculo de margem
3. Dashboard financeiro
4. Relatórios

---

## 19. EDGE CASES

### 19.1 Cenários Especiais

| Cenário | Tratamento |
|---------|-----------|
| Entrega em múltiplos endereços | Multiple DeliveryLocation por SupplyOrder |
| Fornecedor entrega parcialmente | Multiple GoodsReceipt com condition=PARTIAL |
| NF com vários deliveries | Invoice linka com múltiplos SupplierDelivery |
| Recebível parcelado | Multiple Payment por Receivable |
| Cancelamento de empenho | SupplyOrder.status = CANCELLED |
| Reequilíbrio de preços | OrderItem com novo unitPrice + histórico |
| Glosa (dedução) | Payment com amount negativo + notas |
| Substituição de fornecedor | Novo PurchaseOrder com mesmo OrderItem |

### 19.2 Validações

- OrderItem.requestedQty ≥ deliveredQty
- PurchaseOrder.totalCost ≤ SupplyOrder.totalValue (alerta se maior)
- Delivery.acceptedQty ≤ Delivery.quantity
- Invoice.totalValue ≤ SupplyOrder.totalValue - já_faturado
- Payment.amount ≤ Receivable.expectedAmount - já_recebido

---

## 20. MIGRATION STRATEGY

### NÃO EXECUTAR AINDA

Primeiro validar este blueprint. Depois:

1. Criar migration inicial com Contract, SupplyOrder, OrderItem
2. Deploy em staging
3. Testar fluxo básico
4. Iterar

### Ordem de Migrations

```
001_contract_supply_order.sql     — Contrato e Empenho
002_order_item.sql                — Itens do Empenho
003_purchase_order.sql            — Ordem de Compra
004_supplier.sql                  — Fornecedor
005_goods_receipt.sql             — Recebimento
006_supplier_delivery.sql         — Entrega
007_invoice.sql                   — Nota Fiscal
008_receivable.sql                — Recebível
009_payment.sql                   — Pagamento
010_operational_cost.sql          — Custo Operacional
011_document.sql                  — Documentos (se necessário)
```

---

## 21. TESTING STRATEGY

### 21.1 Testes Unitários

- Validação de state machines
- Cálculo de saldo
- Cálculo de margem

### 21.2 Testes de Integração

- Fluxo completo: Opportunity → Contract → SupplyOrder → Purchase → Delivery → Invoice → Payment
- Validação de permissões por tenant
- Tratamento de erros

### 21.3 Testes E2E

- Criar contrato a partir de Opportunity ganha
- Registrar empenho
- Fazer pedido ao fornecedor
- Registrar entrega
- Registrar NF
- Registrar recebimento

---

## RESUMO

### Modelos Novas (11)

1. **Contract** — Instrumento contratual
2. **SupplyOrder** — Empenho/Ordem do órgão
3. **OrderItem** — Item solicitado
4. **PurchaseOrder** — Ordem ao fornecedor
5. **PurchaseOrderItem** — Item comprado
6. **GoodsReceipt** — Recebimento do fornecedor
7. **SupplierDelivery** — Entrega ao órgão
8. **Invoice** — Nota fiscal
9. **Receivable** — Valor a receber
10. **Payment** — Pagamento
11. **OperationalCost** — Custo adicional

### Modelos Reutilizados (6)

1. User (tenant)
2. Opportunity (ganha)
3. Proposal (preços originais)
4. ProposalItem (itens originais)
5. Product (catálogo)
6. Agency (órgão)

### NÃO Criar (9)

1. Inventory
2. Shipping
3. TaxConfig
4. BankingAccount
5. LedgerEntry
6. Accounting
7. Payroll
8. WMS
9. TMS

---

*Documento criado para validação conceitual antes de implementação no Prisma.*
