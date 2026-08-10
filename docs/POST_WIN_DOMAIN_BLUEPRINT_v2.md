# POST-WIN DOMAIN BLUEPRINT v2.0
## Revisão Crítica + Correções

> **Data:** 08/08/2026
> **Versão:** 2.0 (revisada)
> **Status:** ANÁLISE CRÍTICA EM ANDAMENTO

---

## RESOLUÇÃO DA INCONSISTÊNCIA DE CONTAGEM

### Problema Identificado

O resumo original afirmava **"11 modelos novos"** mas a lista continha **13 modelos**:

| Categoria | Modelo | Status |
|-----------|--------|--------|
| Core | Contract | ✅ Contado |
| Core | SupplyOrder | ✅ Contado |
| Core | OrderItem | ✅ Contado |
| Compra | PurchaseOrder | ✅ Contado |
| Compra | PurchaseOrderItem | ✅ Contado |
| Compra | Supplier | ✅ Contado |
| Entrega | GoodsReceipt | ✅ Contado |
| Entrega | SupplierDelivery | ✅ Contado |
| Entrega | DeliveryItem | ✅ Contado |
| Financeiro | Invoice | ✅ Contado |
| Financeiro | Receivable | ✅ Contado |
| Financeiro | Payment | ✅ Contado |
| Financeiro | OperationalCost | ✅ Contado |

**Total real: 13 modelos**, não 11.

### Proposta de Redução

Após análise crítica, propomos **eliminar 2 modelos** através de fusão:

| Modelo Original | Decisão | Motivo |
|----------------|---------|--------|
| `DeliveryItem` | **FUNDIR** com `OrderItem` | Entrega referencia os mesmos itens do empenho |
| `PurchaseOrderItem` | **FUNDIR** com `OrderItem` | Manter uma única linha de item facilita saldos |

**Novo total: 11 modelos** ✅

---

## CRÍTICA 1: GOODS RECEIPT VS SUPPLIER DELIVERY

### Análise

O fluxo atual:
```
Fornecedor → GoodsReceipt (nós recebemos) → SupplierDelivery (nós entregamos) → Órgão
```

**Problema:** O nome `SupplierDelivery` sugere "entrega do fornecedor", mas na verdade representa "nossa entrega ao órgão".

### Nomenclatura Proposta

| Modelo | Nome Atual | Nome Proposto | Definição |
|--------|-----------|---------------|-----------|
| INBOUND | GoodsReceipt | **InboundReceipt** | Recebimento de mercadoria do fornecedor |
| OUTBOUND | SupplierDelivery | **ContractDelivery** | Entrega ao órgão público |

### Validação

- ✅ **InboundReceipt**:清晰地表示 "recebimento de entrada"
- ✅ **ContractDelivery**:清晰地表示 "entrega relacionada ao contrato/instrumento"

---

## CRÍTICA 2: SUPPLY ORDER VS PURCHASE ORDER

### Definição Clara

| Conceito | Nome | Definição | Quem envia? |
|----------|------|-----------|------------|
| **Empenho/Ordem do Órgão** | `SupplyOrder` | Solicitação formal do órgão público | Órgão → Empresa |
| **Ordem de Compra** | `PurchaseOrder` | Pedido interno ao fornecedor | Empresa → Fornecedor |

### Nomenclatura Alternativa Considerada

| Alternativa | Problema |
|-------------|-----------|
| `GovernmentOrder` | Não cobre ARP |
| `OrgOrder` | Confuso |
| `ProcurementOrder` | Confuso com Purchase |

**Decisão: Manter `SupplyOrder` e `PurchaseOrder`** — são termos de domínio universal em procurement.

---

## CRÍTICA 3: CONTRACT COMO AGGREGATE ROOT

### Problema Identificado

Nem toda execução pós-vitória começa com um "contrato" formal:

**Caso ARP (Ata de Registro de Preços):**
```
Pregão vencido
  ↓
ARP (sem contrato formal)
  ↓
12 meses de vigência
  ↓
Diversos empenhos/ordens ao longo do período
```

**Caso Empenho Direto:**
```
Licitação vencida
  ↓
Nota de Empenho (sem contrato)
  ↓
Execução direta
```

### Solução Proposta: Entidade Superior

Introduzir **`AwardExecution`** como aggregate root:

```
Opportunity (GANHA)
  ↓
AwardExecution (1:1) ← NOVO: Aggregate root
  ↓
  ├── Instrument (0:N) ← Contrato, ARP, Empenho
  │     ├── SupplyOrder (1:N)
  │     │     └── OrderItem (1:N)
  │     │           ├── PurchaseOrder (1:N)
  │     │           │     └── InboundReceipt (1:N)
  │     │           └── ContractDelivery (1:N)
  │     │                 └── Invoice (1:N)
  │     │                       ├── Receivable (1:N)
  │     │                       │     └── Payment (1:N)
  │     │                       └── OperationalCost (0:N)
```

### Mas...

Introduzir `AwardExecution` pode ser **over-engineering** se o MVP for simples.

**Alternativa simplicada:** Permitir que `Contract` tenha `contractType = NONE` para casos sem instrumento formal.

**Decisão:** Começar **SEM** `AwardExecution`. Usar `Contract` com `contractType` flexível. Se later surgirem necessidades reais, adicionamos.

---

## CRÍTICA 4: ATA DE REGISTRO DE PREÇOS

### Cenário Modelado

O modelo atual suporta:

```
Opportunity
  ↓
Contract (contractType = PRICE_REGISTRATION)
  ├── vigência: 12 meses
  ├── valor registrado: R$ 500.000
  ├── quantidade registrada: 1000 unidades
  │
  ├── SupplyOrder #1 (mês 2)
  │     ├── OrderItem: 200 unidades @ R$ 50
  │
  ├── SupplyOrder #2 (mês 6)
  │     ├── OrderItem: 300 unidades @ R$ 52
  │
  └── SupplyOrder #3 (mês 10)
        ├── OrderItem: 250 unidades @ R$ 48
```

### Saldos Calculáveis

| Métrica | Cálculo |
|---------|---------|
| Quantidade registrada | Contract.quantity (snapshot) |
| Quantidade solicitada | SUM(SupplyOrder.OrderItem.requestedQty) |
| Saldo disponível | quantidade_registrada - quantidade_solicitada |
| Valor registrado | Contract.totalValue |
| Valor executado | SUM(SupplyOrder.totalValue) |

### DECISÃO: MANTER Contract 1:N SupplyOrder

A estrutura atual é **correta**. A diferença ARP vs Contrato é representada pelo `contractType`.

---

## CRÍTICA 5: CARDINALIDADE — 1 OPORTUNIDADE → N INSTRUMENTOS?

### Validação

Uma oportunidade pode gerar:

| Situação | Cardinalidade | Exemplo |
|----------|---------------|---------|
| 1 contrato formal | 1:1 | Contrato tradicional |
| 1 ARP | 1:1 | Ata de Registro de Preços |
| N ARPs (idades diferentes) | 1:N | Contratos subsequentes |
| 1 Pregão com N itens em ARPs diferentes | 1:N | Itens adjudicados separadamente |

### DECISÃO

Manter `Opportunity 1:N Contract` para suportar múltiplos instrumentos.

**Razão:** Casos reais existem onde uma licitação gera múltiplos contratos (ex: itens de categories diferentes adjudicados separadamente).

---

## CRÍTICA 6: LIFECYCLE DO ITEM

### Mapeamento Completo

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           LIFECYCLE DO ITEM                             │
├─────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  1. EDITAL ITEM                                                          │
│     Source: Edital da licitação                                          │
│     Descrição: item do pregão                                           │
│     Dados: description, quantity, unit                                   │
│     ↕ snapshot quando proposta é criada                                  │
│                                                                          │
│  2. PROPOSAL ITEM                                                        │
│     Source: Proposta submetida                                          │
│     Dados: unitPrice, estimatedCost, brand, model (IMUTÁVEL)            │
│     ↕ referência para product atualizável                               │
│                                                                          │
│  3. AWARDED ITEM (implicit in Contract/SupplyOrder)                     │
│     Source: Resultado da licitação                                       │
│     Dados: winningPrice, finalQuantity                                   │
│     ↕ snapshot na criação do instrumento                                │
│                                                                          │
│  4. ORDER ITEM                                                           │
│     Source: Empenho/Ordem do órgão                                     │
│     Dados: description_snapshot, quantity, unitPrice                      │
│     RELAÇÃO: proposalItemId (referência) + campos_snapshot               │
│     ↕ referência para product atualizável                               │
│                                                                          │
│  5. PURCHASE ITEM (dentro de PurchaseOrder)                             │
│     Source: Ordem ao fornecedor                                         │
│     Dados: supplier_snapshot, actualUnitCost, actualQuantity             │
│     RELAÇÃO: orderItemId (referência)                                   │
│     ↕ não precisa duplicar description                                  │
│                                                                          │
│  6. RECEIPT ITEM (dentro de InboundReceipt)                             │
│     Source: Recebimento do fornecedor                                   │
│     Dados: receivedQuantity, condition                                   │
│     RELAÇÃO: orderItemId (referência)                                   │
│                                                                          │
│  7. DELIVERY ITEM (dentro de ContractDelivery)                          │
│     Source: Entrega ao órgão                                            │
│     Dados: deliveredQuantity, acceptedQuantity                          │
│     RELAÇÃO: orderItemId (referência)                                   │
│                                                                          │
│  8. INVOICE ITEM (dentro de Invoice)                                    │
│     Source: Faturamento                                                 │
│     Dados: quantity, unitPrice, total                                    │
│     RELAÇÃO: deliveryItemId (referência)                                 │
│                                                                          │
└─────────────────────────────────────────────────────────────────────────┘
```

### DECISÃO: SNAPSHOT EM ORDERITEM

**Para evitar dependência de cadastros editáveis:**

`OrderItem` deve conter:
```typescript
{
  // Referência (pode mudar no futuro)
  productId: string;

  // SNAPSHOT (imutável após criação)
  descriptionSnapshot: string;
  unitSnapshot: string;
  brandSnapshot: string?;
  modelSnapshot: string?;
  unitPriceSnapshot: Decimal;  // Preço do contrato/ARP

  // Quantidade (pode variar por empenho)
  requestedQty: Decimal;
}
```

---

## CRÍTICA 7: MONEY MODEL

### Análise do Schema Atual

| Uso Atual | Tipo | Problema |
|-----------|------|----------|
| ProposalItem.unitPrice | `Int` | Não especifica se é cents |
| ProposalItem.totalPrice | `Int` | Não especifica se é cents |
| PriceReference.valorUnitarioEstimado | `Decimal(19,4)` | Alta precisão |
| RadarOpportunityIndex.estimatedValue | `Decimal(15,2)` | Padrão monetário |

**Inconsistência detectada:** ProposalItem usa `Int`, outros usam `Decimal`.

### DECISÃO: PADRÃO UNIFICADO

Para o domínio pós-vitória:

| Campo | Tipo | Justificativa |
|-------|------|---------------|
| Valores monetários | `Decimal(15,2)` | Padrão brasileiro, 2 casas decimais |
| Custos unitários | `Decimal(19,4)` | Para cálculos intermediários de precisão |
| Percentuais | `Decimal(5,2)` | Margens, taxas |

**Razão:** `Decimal(15,2)` é o padrão usado em `totalValue` e valores de contratos públicos.

---

## CRÍTICA 8: QUANTITIES

### Análise do Schema Atual

```prisma
// ProposalItem - PROBLEMA!
quantity Float  @default(1)
```

`Float` para quantidades é **problemático** para:
- 0.5 litros
- 2.5 metros
- 0.25 kg

### DECISÃO: DECIMAL PARA QUANTIDADES

```typescript
{
  quantity: Decimal(15,4);  // 4 casas decimais para frações
  unit: string;            // "L", "kg", "un", "m"
}
```

---

## CRÍTICA 9: SALDO NÃO FRAGIL

### Problema com Campos Derivados

O blueprint original propunha:
```typescript
OrderItem {
  deliveredQty: Decimal @default(0)  // ❌ DUPLICADO
  invoicedQty: Decimal @default(0)  // ❌ DUPLICADO
}
```

**Problema:** Se DeliveryItem.Quantity mudar, `deliveredQty` fica desatualizado.

### DECISÃO: CÁLCULO DINÂMICO

Campos derivados **NÃO devem ser armazenados**. Devem ser **calculados**:

```typescript
// OrderItem (sem campos derivados)
OrderItem {
  id: string
  supplyOrderId: string
  productId: string?
  descriptionSnapshot: string
  requestedQty: Decimal
  unitPriceSnapshot: Decimal
}

// Cálculo de saldo:
async function getOrderItemBalance(orderItemId: string) {
  const item = await prisma.orderItem.findUnique({
    where: { id: orderItemId },
    include: {
      purchaseItems: {
        include: { receipts: true }
      },
      deliveries: {
        include: { invoiceItems: true }
      }
    }
  });

  const purchasedQty = sum(item.purchaseItems.map(pi => pi.quantity));
  const receivedQty = sum(item.purchaseItems.flatMap(pi => pi.receipts.map(r => r.receivedQty)));
  const deliveredQty = sum(item.deliveries.map(d => d.quantity));
  const invoicedQty = sum(item.deliveries.flatMap(d => d.invoiceItems.map(ii => ii.quantity)));

  return {
    requested: item.requestedQty,
    purchased: purchasedQty,
    received: receivedQty,
    delivered: deliveredQty,
    invoiced: invoicedQty,
    remaining: {
      toPurchase: item.requestedQty - purchasedQty,
      toReceive: purchasedQty - receivedQty,
      toDeliver: item.requestedQty - deliveredQty,
      toInvoice: deliveredQty - invoicedQty
    }
  };
}
```

**Razão:** Evita inconsistência. O saldo é sempre calculado em tempo real da fonte da verdade.

---

## CRÍTICA 10: PARTIAL EVERYTHING

### Validação do Blueprint

Todos os modelos devem suportar parcialidade:

| Modelo | Campos de Partialidade | Status |
|--------|------------------------|--------|
| SupplyOrder | totalValue pode ser menor que a soma dos itens | ✅ |
| PurchaseOrder | partial delivery, partial receipt | ✅ |
| InboundReceipt | receivedQty < orderedQty | ✅ |
| ContractDelivery | partial delivery | ✅ |
| Invoice | partial of delivery | ✅ |
| Receivable | partial payment | ✅ |
| Payment | partial of receivable | ✅ |

### DECISÃO: CONFIRMADO

O blueprint suporta "partial everything" corretamente.

---

## CRÍTICA 11: MUITOS-PARA-MUITOS

### Análise de Relacionamentos

| Relacionamento | Original | Reavaliado | Decisão |
|----------------|----------|------------|---------|
| Invoice → ContractDelivery | 1:1 | Pode faturar múltiplas entregas | **M:N opcional** |
| Payment → Receivable | 1:N | Pagamento pode quitar múltiplos | **M:N opcional** |

### Cenários

**Invoice Múltiplas Deliveries:**
```
Invoice #1234 (R$ 50.000)
  │
  ├── ContractDelivery #1 (Hospital Central) - R$ 30.000
  └── ContractDelivery #2 (UBS Norte) - R$ 20.000
```

**Payment Múltiplos Receivables:**
```
Payment #5678 (R$ 100.000)
  │
  ├── Receivable #A (NF #100) - R$ 40.000
  └── Receivable #B (NF #101) - R$ 60.000
```

### DECISÃO

Para MVP, usar **1:N simples** com nota de limitação. Se kebutuhan muncul, adicionar M:N posteriormente.

```typescript
// MVP: 1 Invoice → N ContractDelivery (via linking table se necessário)
// MVP: 1 Receivable → N Payment
```

---

## CRÍTICA 12: RECEIVABLE VS INVOICE

### Pergunta: Que informação existe em Receivable que não pertence à Invoice ou Payment?

| Campo | Invoice | Receivable | Payment |
|-------|---------|------------|---------|
| Valor total | ✅ | ❌ | ❌ |
| Data emissão | ✅ | ❌ | ❌ |
| Número NF | ✅ | ❌ | ❌ |
| Chave NF-e | ✅ | ❌ | ❌ |
| Expected amount | ❌ | ✅ | ❌ |
| Due date | ❌ | ✅ | ❌ |
| Status do recebimento | ❌ | ✅ | ❌ |
| Valor recebido | ❌ | ❌ | ✅ |
| Data pagamento | ❌ | ❌ | ✅ |
| Forma pagamento | ❌ | ❌ | ✅ |

### DECISÃO: MANTER AMBOS

**Invoice** = O documento fiscal (o que foi emitido)
**Receivable** = A expectativa de pagamento (quando e quanto)
**Payment** = O dinheiro que entrou (evento real)

```typescript
Invoice (R$ 100.000)
  ↓ cria
Receivable (esperado: R$ 100.000, vencimento: 30 dias)
  ↓ pagamento parcial
Payment #1 (R$ 60.000) → Receivable.receivedAmount = 60.000, status = PARTIAL
  ↓
Payment #2 (R$ 40.000) → Receivable.receivedAmount = 100.000, status = RECEIVED
```

---

## CRÍTICA 13: SUPPLIER

### Análise

O schema atual tem `SupplierQuote` mas é para fase de proposta, não para gestão de fornecedores na execução.

### Pergunta: Supplier precisa ser novo model?

**Sim**, porque:
- `SupplierQuote` está vinculado a `Analysis` (proposta)
- Na execução, precisamos de fornecedor vinculado a `PurchaseOrder`
- Fornecedor pode ser reutilizado em múltiplas compras
- Precisa de CNPJ, contato, histórico

### DECISÃO: CRIAR SUPPLIER

```typescript
Supplier {
  id: string
  userId: string  // tenant
  cnpj: string (único por tenant)
  name: string
  email: string?
  phone: string?
  address: string?
  notes: string?
  isActive: boolean @default(true)
  createdAt: DateTime
  updatedAt: DateTime

  @@unique([userId, cnpj])
}
```

**Razão:** Fornecedor é entidade com lifecycle próprio e reutilização.

---

## CRÍTICA 14: DOCUMENTS

### Análise do Schema Atual

```prisma
// UploadedDocument - restrito a Analysis
model UploadedDocument {
  analysisId: String  // ❌ HARDCODE
  // ...
}

// CompanyQualificationDocument - específico para qualificação
```

### Abordagens Consideradas

| Abordagem | Vantagens | Desvantagens |
|-----------|-----------|--------------|
| Tabela genérica com parentType | Flexível, única | Sem integridade referencial |
| Tabelas específicas por contexto | Integridade, type-safe | Múltiplas tabelas |
| Polimórfico com FK | Integridade parcial | Complexidade |

### DECISÃO: ABORDAGEM HÍBRIDA

**Para MVP simples:** Usar campo JSON array de URLs + tipo + metadados na entidade principal.

```typescript
Contract {
  // Documents como campo JSON simples
  documents: Json?  // [{type: "CONTRACT", url: "...", uploadedAt: "..."}]

  // Para casos complexos, usar tabela Document independente
}

// Se crescer, migrar para:
// ContractDocument {
//   id, contractId, documentType, fileUrl, uploadedAt
// }
```

**Razão:** Evita over-engineering inicial. Começa simples, migra se necessário.

---

## CRÍTICA 15: TENANT ISOLATION

### Validação

Todos os novos modelos **DEVEM** incluir `userId` (tenant).

```typescript
// Padrão para TODOS os modelos
Contract {
  userId: String  // tenant isolation OBRIGATÓRIO
  // ...
}

SupplyOrder {
  userId: String  // mesmo tenant do Contract pai
  // ...
}
```

### Query Strategy

```typescript
// Repository pattern com tenant por construção
async function getSupplyOrders(userId: string, filters: ...) {
  return prisma.supplyOrder.findMany({
    where: {
      userId,  // SEMPRE incluir
      ...filters
    }
  });
}
```

### DECISÃO: CONFIRMADO

Tenant isolation será implementado em todas as queries via:
1. Repository/Service layer
2. Middleware de validação
3. Constraints no database

---

## CRÍTICA 16: IDEMPOTÊNCIA

### Endpoints Críticos

| Endpoint | Idempotency Risk | Solução |
|----------|-----------------|---------|
| POST /payments | Duplicar pagamento | idempotencyKey unique |
| POST /invoices | Duplicar NF | invoiceKey unique |
| POST /receipts | Duplicar recebimento | receiptReference unique |

### DECISÃO: ADIAR IMPLEMENTAÇÃO

Não implementar infraestrutura de idempotência agora. Projetar para futuro:

```typescript
// Futura implementação:
Payment {
  idempotencyKey: String? @unique
  externalReference: String? @unique  // ID do banco
}
```

---

## CRÍTICA 17: CONCORRÊNCIA

### Análise

Dois usuários simultâneos podem:
- Alterar status de entrega
- Registrar recebimento parcial
- Atualizar valor de custo

### DECISÃO: OPTIMISTIC LOCKING

```typescript
Contract {
  // ... campos
  version: Int @default(0) @updatedAt
}

// Na atualização:
const result = await prisma.contract.updateMany({
  where: {
    id: contractId,
    version: currentVersion
  },
  data: {
    status: 'ACTIVE',
    version: { increment: 1 }
  }
});

if (result.count === 0) {
  throw new ConcurrencyError('Contract foi modificado por outro usuário');
}
```

---

## CRÍTICA 18: DELETE POLICY

### Tabela de Decisões

| Modelo | Política | Razão |
|--------|----------|-------|
| Contract | **SOFT DELETE** | Histórico contratual |
| SupplyOrder | **SOFT DELETE** | Audibilidade |
| PurchaseOrder | **CANCEL** | Cancelamento, não exclusão |
| InboundReceipt | **CANCEL** | Registro de recebimento |
| ContractDelivery | **CANCEL** | Cancelamento de entrega |
| Invoice | **VOID** | NF não pode ser excluída |
| Receivable | **WRITTEN_OFF** | Baixa de recebimento |
| Payment | **REVERSE** | Estorno, não exclusão |

### DECISÃO

Implementar `deletedAt` ou `status = CANCELLED/VOID/WRITTEN_OFF/REVERSED` conforme modelo.

**Nunca usar DELETE hard** em dados financeiros/contratuais.

---

## CRÍTICA 19: STATE MACHINES

### Simplificação Proposta

| Modelo | Estados Originais | Simplificado |
|--------|-------------------|--------------|
| SupplyOrder | PENDING → CONFIRMED → PARTIAL → COMPLETED → CANCELLED | PENDING → CONFIRMED → COMPLETED → CANCELLED |
| PurchaseOrder | DRAFT → SENT → CONFIRMED → PARTIAL → RECEIVED → CANCELLED | DRAFT → SENT → CONFIRMED → RECEIVED → CANCELLED |
| ContractDelivery | PENDING → SHIPPED → DELIVERED → ACCEPTED → ISSUE | PENDING → DELIVERED → ACCEPTED |
| Invoice | PENDING → ISSUED → RECEIVED → RECONCILED → CANCELLED | DRAFT → ISSUED → CANCELLED |

### DECISÃO

Simplificar para 3-5 estados máximo por modelo. "PARTIAL" é implícito quando há itens parcialmente atendidos.

---

## CRÍTICA 20: OPERATIONAL COST

### Campos Necessários

```typescript
OperationalCost {
  id: string
  userId: string  // tenant
  contractId: string?
  supplyOrderId: string?
  type: CostType  // FREIGHT | INSTALLATION | TRAVEL | INSURANCE | OTHER
  description: string
  amount: Decimal(15,2)
  occurredAt: DateTime
  supplierId: string?  // de quem pagamos?
  receiptUrl: string?  // comprovante
  isPlanned: boolean @default(false)  // planejamento vs realizado
  createdAt: DateTime
  updatedAt: DateTime
}
```

### DECISÃO: MANTER COMO ENTIDADE

OperationalCost justifica sua existência porque:
1. Diferencia custos de compra de custos operacionais
2. Pode ser vinculado a qualquer nível (contrato, ordem, entrega)
3. Permite categorization para análise

---

## CRÍTICA 21: ESTIMATED VS ACTUAL

### Campos Propostos

```typescript
// No PurchaseOrder
estimatedTotal: Decimal(15,2)?  // Planejamento
actualTotal: Decimal(15,2)?      // Real após compra

// No OperationalCost
isPlanned: boolean  // true = previsão, false = realizado
```

### DECISÃO: CAMPOS SEPARADOS

Manter `estimatedXxx` e `actualXxx` como campos separados quando ambos existirem.

---

## CRÍTICA 22: MARGEM

### Fórmula oficial

Baseado no Proposal existente, a fórmula de margem é:

```
Margem (%) = (Preço Venda - Custo) / Preço Venda * 100
```

**Para pós-vitória:**

```typescript
interface MarginAnalysis {
  // Proposta original
  estimatedCost: Decimal;        // Proposal.estimatedCost
  winningPrice: Decimal;         // Proposal.winningPrice
  estimatedMargin: Decimal;      // Proposal.profitMargin

  // Real
  actualPurchaseCost: Decimal;    // SUM(PurchaseOrderItem.totalCost)
  operationalCosts: Decimal;     // SUM(OperationalCost.amount)

  // Calculado
  totalCost: Decimal;            // actualPurchaseCost + operationalCosts
  invoicedAmount: Decimal;       // SUM(Invoice.totalValue)
  receivedAmount: Decimal;       // SUM(Payment.amount)

  // Métricas
  realMargin: Decimal;          // (invoicedAmount - totalCost) / invoicedAmount
  profit: Decimal;              // receivedAmount - totalCost
}
```

### DECISÃO: USAR A MESMA FÓRMULA

A fórmula de margem **não deve mudar** entre proposta e execução.

---

## MATRIZ DE DECISÃO FINAL

| Model | Manter | Renomear | Fundir | Remover | Motivo |
|-------|--------|----------|--------|---------|--------|
| Contract | ✅ | - | - | - | Aggregate root essencial |
| SupplyOrder | ✅ | - | - | - | Core do domínio |
| OrderItem | ✅ | - | - | - | Core, manter snapshots |
| PurchaseOrder | ✅ | - | - | - | Core para compras |
| PurchaseOrderItem | ❌ | - | FUNDIR → OrderItem | - | Redundante, usar reference |
| Supplier | ✅ | - | - | - | Necessário para compras |
| InboundReceipt | ✅ | Renomear de GoodsReceipt | - | - | Nomenclatura mais clara |
| ContractDelivery | ✅ | Renomear de SupplierDelivery | - | - | Nomenclatura mais clara |
| DeliveryItem | ❌ | - | FUNDIR → OrderItem | - | Redundante |
| Invoice | ✅ | - | - | - | Controle fiscal |
| Receivable | ✅ | - | - | - | Expectativa de pagamento |
| Payment | ✅ | - | - | - | Evento financeiro |
| OperationalCost | ✅ | - | - | - | Custos adicionais |
| AwardExecution | ❌ | - | - | REMOVER | Over-engineering para MVP |

**Total final: 11 modelos** ✅

---

## ERD CONCEITUAL FINAL

```
┌─────────────────────────────────────────────────────────────────────────┐
│                            OPPORTUNITY (GANHA)                          │
│  source: Opportunity Pipeline                                            │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ 1:N (1 oportunidade = N contratos)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                              CONTRACT                                   │
│  - id, userId (tenant)                                                  │
│  - opportunityId (link)                                                 │
│  - contractType (CONTRACT | PRICE_REGISTRATION | FRAMEWORK_AGREEMENT)  │
│  - contractNumber (nullable)                                            │
│  - status (DRAFT → ACTIVE → COMPLETED → CANCELLED)                     │
│  - totalValue (Decimal 15,2)                                            │
│  - quantity (Decimal 15,4)                                              │
│  - startDate, endDate                                                   │
│  - documents (Json array de URLs)                                       │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ 1:N
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                            SUPPLY_ORDER                                 │
│  - id, userId (tenant)                                                 │
│  - contractId (FK)                                                     │
│  - orderNumber (número do empenho)                                     │
│  - status (PENDING | CONFIRMED | COMPLETED | CANCELLED)                │
│  - totalValue (Decimal 15,2)                                           │
│  - requestedAt (DateTime)                                              │
│  - deliveryDeadline (DateTime)                                         │
│  - notes (string?)                                                     │
└─────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ 1:N
                                    ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                             ORDER_ITEM                                  │
│  - id, userId (tenant)                                                 │
│  - supplyOrderId (FK)                                                  │
│  - proposalItemId (FK nullable - referência)                            │
│  - productId (FK nullable - referência)                                │
│                                                                          │
│  // SNAPSHOT (imutável após criação)                                    │
│  - descriptionSnapshot (string)                                         │
│  - unitSnapshot (string)                                                │
│  - brandSnapshot (string?)                                              │
│  - modelSnapshot (string?)                                              │
│  - unitPriceSnapshot (Decimal 15,2)                                    │
│                                                                          │
│  // QUANTIDADES (por empenho)                                           │
│  - requestedQty (Decimal 15,4)                                         │
└─────────────────────────────────────────────────────────────────────────┘
                │                                   │
                │                                   │
                ▼                                   ▼
┌─────────────────────────────┐     ┌─────────────────────────────────────┐
│       PURCHASE_ORDER         │     │        CONTRACT_DELIVERY            │
│  - id, userId (tenant)      │     │  - id, userId (tenant)             │
│  - supplyOrderId (FK nullable)│     │  - supplyOrderId (FK)             │
│  - supplierId (FK)          │     │  - status (PENDING|DELIVERED|ACCEPTED)│
│  - status                   │     │  - deliveredAt (DateTime?)          │
│  - estimatedTotal (Decimal?) │     │  - acceptedAt (DateTime?)          │
│  - actualTotal (Decimal?)    │     │  - acceptedQty (Decimal 15,4)      │
│  - orderDate (DateTime)      │     │  - recipientName (string?)         │
│  - notes (string?)           │     │  - deliveryProofUrl (string?)      │
└─────────────┬───────────────┘     └──────────────────┬──────────────────┘
              │                                          │
              │ 1:N                                     │ 1:N
              ▼                                          ▼
┌─────────────────────────────┐     ┌─────────────────────────────────────┐
│      INBOUND_RECEIPT        │     │             INVOICE                 │
│  - id, userId (tenant)      │     │  - id, userId (tenant)             │
│  - purchaseOrderId (FK)     │     │  - supplyOrderId (FK nullable)      │
│  - orderItemId (FK)         │     │  - invoiceNumber (string)           │
│  - receivedQty (Decimal 15,4)│     │  - invoiceKey (string?)            │
│  - receivedAt (DateTime)    │     │  - totalValue (Decimal 15,2)       │
│  - condition (GOOD|DAMAGED) │     │  - issueDate (DateTime)            │
│  - notes (string?)          │     │  - status (DRAFT|ISSUED|CANCELLED) │
│  - confirmedBy (string?)    │     │  - xmlUrl (string?)                │
└─────────────────────────────┘     │  - pdfUrl (string?)                │
                                    └──────────────────┬──────────────────┘
                                                       │ 1:N
                                                       ▼
                                    ┌─────────────────────────────────────┐
                                    │           RECEIVABLE               │
                                    │  - id, userId (tenant)             │
                                    │  - invoiceId (FK)                  │
                                    │  - expectedAmount (Decimal 15,2)   │
                                    │  - dueDate (DateTime?)             │
                                    │  - status (PENDING|RECEIVED|OVERDUE|WRITTEN_OFF)│
                                    │  - receivedAmount (Decimal 15,2)   │
                                    └──────────────────┬──────────────────┘
                                                       │ 1:N
                                                       ▼
                                    ┌─────────────────────────────────────┐
                                    │             PAYMENT                 │
                                    │  - id                               │
                                    │  - receivableId (FK)                │
                                    │  - amount (Decimal 15,2)            │
                                    │  - paymentDate (DateTime)           │
                                    │  - paymentMethod (PIX|TRANSFER...)  │
                                    │  - reference (string?)              │
                                    │  - notes (string?)                  │
                                    └─────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│                             SUPPLIER                                    │
│  - id, userId (tenant)                                                  │
│  - cnpj (string unique por tenant)                                      │
│  - name (string)                                                        │
│  - email (string?)                                                      │
│  - phone (string?)                                                      │
│  - address (string?)                                                    │
│  - isActive (boolean)                                                   │
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│                          OPERATIONAL_COST                               │
│  - id, userId (tenant)                                                 │
│  - contractId (FK nullable)                                             │
│  - supplyOrderId (FK nullable)                                          │
│  - type (FREIGHT|INSTALLATION|TRAVEL|INSURANCE|OTHER)                 │
│  - description (string)                                                 │
│  - amount (Decimal 15,2)                                               │
│  - occurredAt (DateTime)                                               │
│  - supplierId (FK nullable)                                             │
│  - receiptUrl (string?)                                                 │
│  - isPlanned (boolean)                                                 │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## COMMAND CENTER SIGNALS

### Métricas Derivadas dos Modelos

| Modelo | Signal para Home |
|--------|------------------|
| Contract | "X contratos em execução" |
| SupplyOrder | "X ordens pendentes de compra" |
| PurchaseOrder | "X pedidos aguardando confirmação do fornecedor" |
| InboundReceipt | "X recebimentos pendentes" |
| ContractDelivery | "X entregas esta semana", "X entregas vencendo amanhã" |
| Invoice | "R$ X disponíveis para faturar" |
| Receivable | "R$ X a receber", "R$ X vencidos" |
| Payment | "R$ X recebidos este mês" |
| OperationalCost | "R$ X em custos operacionais" |

---

## ANALYTICS FUTURO (Preservar Capacidade)

O modelo permite calcular futuramente:

| Pergunta | Como Calcular |
|----------|---------------|
| Lucro por contrato | SUM(Payment) - SUM(PurchaseOrder.actualTotal) - SUM(OperationalCost) |
| Lucro por órgão | JOIN Agency, Contract, Payments |
| Margem prevista vs real | Contract.totalValue vs calculated margin |
| Fornecedor mais usado | COUNT(DISTINCT PurchaseOrder) GROUP BY Supplier |
| Prazo médio de entrega | AVG(ContractDelivery.deliveredAt - ContractDelivery.createdAt) |
| Ciclo de caixa | AVG(Payment.paymentDate - Invoice.issueDate) |

---

## PRÓXIMOS PASSOS

1. ✅ P0 corrigidos e testados
2. ⏳ Revisão crítica completa
3. ✅ ERD final definido
4. ⏳ Search baseline
5. ⏳ Company Profile matrix
6. ⏳ Validação final do blueprint
7. ⏳ Decisão sobre implementação

---

*Documento revisado criticamente em 08/08/2026*
