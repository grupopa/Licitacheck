# LicitaCheck Product Architecture — VNext

Documento de referência para a futura transformação de UI/UX.

---

## Product Vision

LicitaCheck é uma plataforma que transforma o ciclo completo de licitações públicas em uma operação fluida e profissional:

> **ENCONTREI → DECIDI → PARTICIPEI → GANHEI → COMPREI → ENTREGUEI → FATUREI → RECEBI → LUCREI**

O usuário deve perceber **UMA única jornada operacional**, não módulos desconectados.

---

## End-to-End Journey

```
┌────────────────────────────────────────────────────────────────────────┐
│ DISCOVERY                                                               │
│ Radar → Oportunidades → Análise → Decisão                               │
└────────────────────────────────────────────────────────────────────────┘
                               ↓
┌────────────────────────────────────────────────────────────────────────┐
│ PREPARATION                                                             │
│ Proposta → Precificação → Envio                                        │
└────────────────────────────────────────────────────────────────────────┘
                               ↓
┌────────────────────────────────────────────────────────────────────────┐
│ RESULT                                                                  │
│ Resultado → Início da Execução                                         │
└────────────────────────────────────────────────────────────────────────┘
                               ↓
┌────────────────────────────────────────────────────────────────────────┐
│ EXECUTION                                                               │
│ Instrumento → Ordem → Compra → Recebimento → Entrega → Aceite          │
└────────────────────────────────────────────────────────────────────────┘
                               ↓
┌────────────────────────────────────────────────────────────────────────┐
│ FINANCIAL                                                               │
│ Faturamento → Recebível → Pagamento → Margem                          │
└────────────────────────────────────────────────────────────────────────┘
                               ↓
┌────────────────────────────────────────────────────────────────────────┐
│ INTELLIGENCE                                                            │
│ Dados retroalimentam: Preços, Fornecedores, Categorias                 │
└────────────────────────────────────────────────────────────────────────┘
```

---

## Functional Domains

### 1. DISCOVER (Descoberta)
**Responsibility:** Encontrar e filtrar oportunidades relevantes

**Features:**
- Radar de oportunidades (PNCP, diários, portais)
- Busca inteligente
- Alertas personalizados
- Match com perfil de atuação

**Primary Objects:**
- `RadarOpportunityIndex`
- `Monitoring`

**Navigation:** PRIMARY NAV

---

### 2. DECIDE (Decisão)
**Responsibility:** Analisar e decidir participar ou não

**Features:**
- Análise de edital
- Verificação de requisitos
- Precificação inteligente
- Análise de concorrência
- AI Chat para dúvidas

**Primary Objects:**
- `Analysis`
- `OpportunityAssessment`

**Navigation:** PRIMARY NAV

---

### 3. PREPARE (Preparação)
**Responsibility:** Preparar e enviar proposta competitiva

**Features:**
- Geração de proposta
- Precificação por item
- Perfis de habilitação
- Checklist de documentos

**Primary Objects:**
- `Proposal`
- `ProposalItem`

**Navigation:** PRIMARY NAV

---

### 4. EXECUTE (Execução)
**Responsibility:** Gerenciar execução do contrato

**Features:**
- Registro de instrumentos
- Ordem de fornecimento
- Gestão de compras
- Recebimento de mercadorias
- Entregas ao órgão
- Aceite de entregas
- Faturamento
- Recebimentos

**Primary Objects:**
- `PostWinCase`
- `Instrument`
- `SupplyOrder`
- `PurchaseOrder`
- `ContractDelivery`
- `Acceptance`
- `Invoice`
- `Receivable`
- `Payment`

**Navigation:** PRIMARY NAV (unified workspace)

---

### 5. FINANCIAL (Financeiro)
**Responsibility:** Acompanhamento financeiro completo

**Features:**
- Dashboard de resultados
- Margem estimada vs real
- Fluxo de caixa
- Projeção de recebimentos
- Análise de lucratividade

**Primary Objects:**
- `FinancialResultService` (aggregated view)

**Navigation:** PRIMARY NAV (tab do workspace)

---

### 6. INTELLIGENCE (Inteligência)
**Responsibility:** Alimentar decisões com dados reais

**Features:**
- Histórico de preços por fornecedor
- Performance de fornecedores
- Lucratividade por categoria
- benchmarks de prazo

**Navigation:** HIDDEN SYSTEM DOMAIN

---

## Primary Business Objects

Objetos que merecem **workspace dedicado**:

| Object | Workspace | Reason |
|--------|-----------|--------|
| `Analysis` | Opportunity Workspace | Análise completa de uma licitação |
| `PostWinCase` | Execution Workspace | Visão unificada da execução |
| `Supplier` | Supplier Workspace | Gestão de fornecedores |
| `PurchaseOrder` | Purchase Workspace | Gestão de compras |
| `ContractDelivery` | Delivery Workspace | Acompanhamento de entregas |
| `Invoice` | Financial Workspace | Faturamento e recebimentos |

**NOT Primary Workspace:**
- `ExecutionItem` — Inline no PostWinCase
- `SupplyOrderItem` — Inline na SupplyOrder
- `PurchaseOrderItem` — Inline na PurchaseOrder
- `DeliveryItem` — Inline na Delivery
- `Acceptance` — Inline na Delivery
- `InvoiceItem` — Inline na Invoice
- `Receivable` — Inline no Financial
- `Payment` — Inline no Financial
- `OperationalCost` — Inline no Financial

---

## User Roles

### 1. Gestor
**Responsibilities:** Visão geral, decisões estratégicas
**Primary Modules:** Dashboard, Command Center, All Executions
**Needs:** KPIs, Margem geral, Fluxo de caixa

### 2. Analista de Licitação
**Responsibilities:** Encontrar e analisar oportunidades
**Primary Modules:** Radar, Oportunidades, Propostas
**Needs:** Análises detalhadas, comparativos, AI

### 3. Comprador
**Responsibilities:** Gerir compras e fornecedores
**Primary Modules:** Fornecedores, Pedidos de Compra
**Needs:** Cotação, tracking de entrega, histórico

### 4. Operador/Logística
**Responsibilities:** Execução operacional
**Primary Modules:** Entregas, Recebimentos, Aceite
**Needs:** Checklist, prazos, status

### 5. Financeiro
**Responsibilities:** Faturamento e cobrança
**Primary Modules:** Faturas, Recebíveis, Pagamentos
**Needs:** Vencimentos, inadimplência, fluxo

### 6. Diretoria
**Responsibilities:** Resultados e estratégia
**Primary Modules:** Dashboard, Margem, Command Center
**Needs:** Visão consolidada, tendências, anomalias

---

## Role-to-Module Matrix

| Role | Radar | Opportunity | Proposal | Execution | Financial | Command Center |
|------|-------|-------------|----------|-----------|-----------|----------------|
| Gestor | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Analista | ✓✓ | ✓✓ | ✓✓ | ✓ | - | ✓ |
| Comprador | - | - | - | ✓✓ | - | ✓ |
| Operador | - | - | - | ✓✓ | - | ✓ |
| Financeiro | - | - | - | ✓ | ✓✓ | ✓✓ |
| Diretoria | ✓ | ✓ | - | ✓✓ | ✓✓ | ✓✓✓ |

(✓ = usa, ✓✓ = usa frequentemente, ✓✓✓ = depende para decisões)

---

## Navigation Classification

### PRIMARY NAVIGATION (Sidebar)

1. **Radar** — Icon: 🔍
   - Dashboard de oportunidades
   - Alertas

2. **Oportunidades** — Icon: 📋
   - Pipeline de análise
   - Propostas

3. **Execução** — Icon: ⚡
   - Todos os casos
   - Workspace unificado

4. **Financeiro** — Icon: 💰
   - Visão consolidada
   - Margem geral

### SECONDARY NAVIGATION (Within Module)

**Execução Workspace:**
- Fornecedores
- Compras
- Entregas
- Faturas

**Oportunidade Workspace:**
- Análise
- Proposta
- AI Chat

### CONTEXTUAL WORKSPACE

- Opportunity Workspace (por oportunidade)
- PostWin Workspace (por caso)
- Supplier Workspace (por fornecedor)

### HIDDEN SYSTEM DOMAIN

- Acceptance (inline)
- InvoiceItem (inline)
- OperationalCost (inline)
- PriceIntelligence (background)
- SupplierPerformance (background)

---

## Global Search Scope

### CTRL+K / CMD+K — Command Palette

| Entity | Searchable Fields |
|--------|------------------|
| Oportunidade | número do processo, órgão, objeto, UASG |
| Análise | nome, objeto |
| Proposta | número, oportunidade |
| Execução | nome, órgão, número do contrato |
| Fornecedor | nome, CNPJ |
| Pedido de Compra | número, fornecedor, status |
| Entrega | número, execução, status |
| Fatura/NF | número, série, execução |
| Recebível | número, valor, status |

### Search Ranking
1. Oportunidades ativas
2. Execuções em andamento
3. Faturas pendentes
4. Histórico recente

---

## Data Flywheel

```
PRE-SALE → POST-SALE → FEEDBACK
    ↓            ↓           ↓
  Preços      Custos      Preços
  Propostas   Margens     Fornecedores
  Concorrência  Prazos     Categorias
    ↓            ↓           ↓
  Melhores ← Melhorias ← Melhorias
  Decisões    Execução    Precificação
```

### Feedback Loops

1. **Price Loop**: Proposal.price → PO.cost → PriceIntelligence
2. **Margin Loop**: Est.margin → Act.margin → CategoryPerformance
3. **Supplier Loop**: PO → Receipt → SupplierScore → FuturePO
4. **Timeline Loop**: Expected → Actual → LeadTimeBenchmark

---

## Financial Intelligence

### Revenue Layers

| Layer | Source | Cálculo |
|-------|--------|---------|
| Awarded | ExecutionItem | `qty * price` |
| Accepted | Acceptance | `qty * price` |
| Invoiced | Invoice | `sum(total)` |
| Received | Payment | `sum(amount)` |

### Cost Layers

| Layer | Source | Cálculo |
|-------|--------|---------|
| Committed | PurchaseOrder (active) | `sum(total)` |
| Actual | PO (received) + OperationalCost | `sum + costs` |

### Margin

| Metric | Formula |
|--------|---------|
| Estimated | `(Awarded - Committed) / Awarded * 100` |
| Actual | `(Invoiced - Actual) / Invoiced * 100` |
| Diff | `Actual - Estimated` |

---

## Source of Truth Summary

| Information | Source |
|-------------|--------|
| Oportunidade | `RadarOpportunityIndex` |
| Análise | `Analysis` |
| Proposta | `Proposal` |
| Execução | `PostWinCase` |
| Fornecedor | `Supplier` |
| Compra | `PurchaseOrder` |
| Entrega | `ContractDelivery` |
| Aceite | `Acceptance` |
| Fatura | `Invoice` |
| Recebível | `Receivable` |
| Pagamento | `Payment` |
| Margem | `FinancialResultService` |

---

## Status Architecture

### State Machine Overview

```
OPPORTUNITY PIPELINE
NOVA → TRIAGEM → ANALISE → APROVADA → PROPOSTA → RESULTADO → CONTRATADA → EXECUÇÃO

POST-WIN EXECUTION
DRAFT → ACTIVE → COMPLETED

PROCUREMENT
DRAFT → ORDERED → PARTIALLY_RECEIVED → RECEIVED

DELIVERY
DRAFT → READY → IN_TRANSIT → DELIVERED → ACCEPTED

FINANCIAL
DRAFT → ISSUED → PAID | OVERDUE
```

### Valid Transitions (Critical)

| From | To | Action Required |
|------|-----|----------------|
| DRAFT | ACTIVE | Confirmar início |
| ORDERED | PARTIALLY_RECEIVED | Receber parcial |
| RECEIVED | DELIVERED | Confirmar entrega |
| DELIVERED | ACCEPTED | Aceite do órgão |
| ISSUED | PAID | Registrar pagamento |

---

## Product Language Glossary

### Internal → User-Facing

| Technical | User-Facing |
|-----------|-------------|
| PostWinCase | Execução |
| Instrument | Instrumento |
| SupplyOrder | Ordem de Fornecimento |
| PurchaseOrder | Pedido de Compra |
| InboundReceipt | Recebimento |
| ContractDelivery | Entrega |
| Acceptance | Aceite |
| Invoice | Faturamento |
| Receivable | A Receber |
| Payment | Recebimento |

### Status Labels

| Status | Label | Color |
|--------|-------|-------|
| ACTIVE | Ativa | Verde |
| PENDING | Pendente | Amarelo |
| OVERDUE | Vencido | Vermelho |
| COMPLETED | Concluída | Verde |
| CANCELLED | Cancelada | Vermelho |

---

## Information Density Map

| Module | Density | Reason |
|--------|---------|--------|
| Radar | VERY HIGH | Muitas oportunidades, muitos campos |
| Opportunity | HIGH | Análise detalhada, AI, documentos |
| Proposal | MEDIUM | Formulário focado |
| Execution (List) | HIGH | Muitos casos simultâneos |
| Execution (Detail) | VERY HIGH | Muitos domínios, muitos dados |
| Financial | HIGH | Métricas, gráficos, tabelas |
| Settings | LOW | Poucos campos |

---

## Mobile Priority Map

| Feature | Priority | Rationale |
|---------|----------|------------|
| Ver Oportunidades | FULL MOBILE | Check diário |
| Ver Status Entrega | FULL MOBILE | Acompanhamento |
| Registrar Recebimento | MOBILE ACTION | No armazém |
| Criar/Editar PO | MOBILE VIEW | Difícil em mobile |
| Dashboard Executivo | DESKTOP | Análise complexa |
| Radar | DESKTOP OPTIMIZED | Muita informação |
| Análise de Edital | DESKTOP ONLY | Uso intensivo |

---

## UX Debt

### Critical (Fix in UI Phase)
1. Status badges inconsistentes entre módulos
2. Currency formatting diferente em cada lugar
3. DRAFT status usa cor warn em vez de neutral
4. Sem breadcrumb em workspaces

### High (Fix in UI Phase)
5. Duas versões de ExecutionSummary (v1 e v2)
6. Currency sem maximumFractionDigits em alguns lugares
7. Loading states inconsistentes
8. Error messages não semânticas

### Medium (Plan for UI Phase)
9. Sem skeleton em listas grandes
10. Tables não responsivas
11. Empty states sem ilustração
12. Tooltips faltando em ícones

### Low (Nice to Have)
13. Icons não consistentes (lucide vs custom)
14. Sem keyboard shortcuts
15. Sem dark mode

---

## Design System Inventory

### Colors (Keep)
- Primary: Brand blue
- Success: Green variants
- Warning: Yellow variants
- Destructive: Red variants
- Neutral: Gray variants

### Components (Consolidate)
| Current | Target |
|---------|--------|
| Multiple Badge variants | Single Badge with props |
| Custom StatusBadge | Unified getStatusBadge() |
| Multiple Card variants | Single Card with slots |
| Custom KPI components | MetricCard |
| Multiple form patterns | Single Form pattern |

### Patterns (Keep)
- shadcn/ui base components
- Tailwind for styling
- Radix for accessible primitives
- clsx for conditional classes

---

## Technical Constraints

1. **Next.js App Router** — Must maintain
2. **Prisma** — ORM choice locked
3. **PostgreSQL** — Database locked
4. **shadcn/ui** — Component library locked
5. **Tailwind** — Styling locked

---

## Performance Considerations

### Current Issues
1. N+1 queries em PostWinCase → many relations
2. Heavy includes on workspace load
3. No pagination on case lists

### Recommendations
1. Paginate all lists > 20 items
2. Lazy load non-critical tabs
3. Summary first, details on demand
4. Cache financial summaries (5 min TTL)

---

## UI Opportunities

### Quick Wins
1. Add breadcrumb to PostWin workspace
2. Centralize status badge utility
3. Standardize currency formatting
4. Add semantic error messages

### Medium Effort
5. Unified PostWin workspace (all tabs)
6. Command palette (CTRL+K)
7. Financial dashboard
8. Supplier performance view

### Long Term
9. Real-time updates (WebSocket)
10. Mobile app
11. AI copilot for execution
12. Predictive analytics

---

## Readiness Assessment

| Area | Status | Notes |
|------|--------|-------|
| Domain completeness | ✅ READY | All domains implemented |
| Data consistency | ✅ READY | Int cents, Decimal(15,4) |
| API coverage | ✅ READY | All CRUD + business logic |
| UI components | ⚠️ NEEDS WORK | Consolidar patterns |
| Navigation | ⚠️ NEEDS WORK | Breadcrumbs, routing |
| Status consistency | ⚠️ NEEDS WORK | Badge colors |
| Financial formulas | ✅ READY | Centralized service |
| Tenant isolation | ✅ READY | All services check userId |
| Test coverage | ✅ READY | 95 postwin tests passing |

---

## Next Steps

### Phase 1: Foundation (UI Sprint 1)
1. Centralized status badge utility
2. Standardized currency formatter
3. Breadcrumb component
4. Unified error messages

### Phase 2: Consolidation (UI Sprint 2)
5. Unified PostWin workspace
6. Financial dashboard
7. Command palette

### Phase 3: Enhancement (UI Sprint 3+)
8. Mobile optimization
9. Real-time updates
10. AI copilot integration

---

## Document History

| Version | Date | Changes |
|---------|------|---------|
| 1.0 | 2026-01-XX | Initial version for UI/UX phase |
