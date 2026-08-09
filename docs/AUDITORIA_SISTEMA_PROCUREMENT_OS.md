# AUDITORIA SISTEMA — TRANSFORMAÇÃO EM PROCUREMENT OPERATING SYSTEM

> **Data:** 08/08/2026
> **Status:** Auditoria Inicial
> **Baseado em:** MASTER PROMPT — Transformação da Plataforma

---

## 1. EXECUTIVE SUMMARY

### Estado Real do Sistema

O Licitacheck é um sistema robusto de gestão de licitações públicas brasileiras, com ~1.252 arquivos TypeScript/TSX, 89 modelos Prisma e 87 arquivos de teste. A arquitetura é Next.js 16 App Router + PostgreSQL + Prisma.

**Classificação Geral:**

| Área | Estado | Nota |
|------|--------|------|
| Arquitetura Base | ✅ MANTER | Next.js App Router moderno |
| Radar/Busca | 🔁 MELHORAR | Funcional mas precisa de otimização |
| Pipeline | 🔁 MELHORAR | Existe mas fragmentado |
| Propostas | 🔁 REFATORAR | Serviço monolítico (47KB) |
| Contratos | ❌ GAP | Modelos existem, UI incipiente |
| Execução | ❌ GAP | Não implementado |
| Financeiro | ❌ GAP | Apenas billing de assinatura |
| Command Center | 🔁 MELHORAR | Dashboard existe mas não é operacional |

---

## 2. ARCHITECTURE MAP

### Estrutura de Diretórios

```
Licitacheck/
├── app/                    # 56 diretórios - Next.js App Router
│   ├── api/               # 47 endpoints
│   ├── radar/             # Busca de licitações
│   ├── opportunities/     # Pipeline
│   ├── analyses/          # Análises de edital
│   ├── proposals/         # Propostas
│   └── ...
├── components/            # 204 arquivos React
│   ├── ui/               # 24 componentes base (shadcn)
│   ├── radar/            # 34 componentes
│   ├── opportunities/    # 20 componentes
│   └── ...
├── server/               # Backend
│   ├── services/         # 58 módulos
│   │   ├── radar/       # 58 arquivos (maior módulo)
│   │   ├── analysis/    # 13 arquivos + 154KB monolito
│   │   ├── pricing/     # 10 arquivos
│   │   └── ...
│   ├── auth/            # Autenticação
│   └── integrations/    # Integrações externas
├── prisma/              # Schema 2.670 linhas, 89 models
├── lib/                 # Utilitários client-side
├── scripts/             # 53 scripts de infra
└── tests/               # 87 arquivos de teste
```

### Stack Tecnológica

| Camada | Tecnologia | Versão |
|--------|------------|--------|
| Framework | Next.js | 16.x |
| Runtime | Node.js | 20+ |
| Database | PostgreSQL (Neon) | - |
| ORM | Prisma | 6.x |
| UI | React + Tailwind + shadcn | 19.x |
| Testes | Vitest | 4.x |
| Cache | Upstash Redis | - |
| Email | Brevo | - |
| Pagamentos | Asaas | - |

---

## 3. DATABASE AUDIT

### Models Identificados (89 total)

**Core Business:**
- `User`, `UserSession`, `OAuthAccount` - Autenticação
- `UserBusinessProfile` - Perfil empresarial
- `RadarOpportunityIndex`, `RadarOpportunityItem` - Oportunidades
- `Analysis` - Análises de edital
- `Proposal`, `ProposalItem` - Propostas
- `EditalFile`, `EditalItem` - Documentos

**Pós-Vitória (Gap Parcial):**
- `Contract` - Modelo existe
- `ContractItem` - Modelo existe
- `ContractDelivery` - Modelo existe
- `ContractFinancial` - Modelo existe

**Financeiro (Gap):**
- Apenas `Billing` para assinaturas SaaS
- Sem gestão de faturamento de contratos
- Sem controle de recebíveis

**Problemas Identificados:**

1. **Soft Delete Inconsistente**
   - Alguns models têm `deletedAt`, outros não
   - Sem política uniforme de auditoria

2. **Tenant Isolation**
   - Campo `userId` presente na maioria
   - Mas sem row-level security no DB

3. **Histórico de Alterações**
   - Alguns campos críticos sem versionamento
   - `status` sobrescrito sem histórico

---

## 4. PRODUCT MAP

### Funcionalidades Existentes

| Módulo | Status | Arquivos | Notas |
|--------|--------|----------|-------|
| Radar | ✅ | 58 | Busca PNCP + portais estaduais |
| Análise | ✅ | 13 + monolito | Extração e análise de editais |
| Scoring | ✅ | 6 | Engine 0-10 com explicabilidade |
| Propostas | 🔁 | 1 (47KB) | Funcional mas monolítico |
| Kit Documentos | ✅ | 5 | Geração de checklist ZIP |
| Monitoramento | ✅ | 5 | Acompanhamento de processos |
| Agenda | ✅ | 6 | Calendário de sessões |
| Notificações | ✅ | 5 | Email + WhatsApp |
| Billing | ✅ | 7 | Assinaturas via Asaas |

### Funcionalidades Faltantes (Gap Analysis)

| Funcionalidade | Prioridade | Esforço | Impacto |
|----------------|------------|---------|---------|
| Command Center | P0 | Médio | Alto |
| Contract Workspace | P1 | Alto | Alto |
| Execution/Entregas | P1 | Alto | Alto |
| Financial Operations | P1 | Médio | Alto |
| Supplier Intelligence | P2 | Médio | Médio |
| Price Intelligence | P1 | Médio | Alto |
| Global Search (⌘K) | P2 | Baixo | Médio |
| Competitive Intelligence | P3 | Médio | Baixo |

---

## 5. USER JOURNEY ATUAL

### Fluxo Existente

```
Descoberta (Radar)
    ↓
Triagem (Opportunity Card)
    ↓
Análise (AI Lab)
    ↓
Decisão (Pipeline Kanban)
    ↓
Proposta (Formulário)
    ↓
[QUEBRA]
    ↓
???
```

### Fluxo Desejado (Procurement OS)

```
Descoberta → Triagem → Análise → Decisão → Proposta →
Participação → Resultado → Contrato → Compra → Entrega →
Faturamento → Recebimento → Análise de Margem
```

**Gap Principal:** Tudo após "Proposta" está ausente ou fragmentado.

---

## 6. CRITICAL PROBLEMS

### P0 - Bloqueantes

1. **Serviço analysis-service.ts (154KB)**
   - God Service com múltiplas responsabilidades
   - Difícil manutenção e testes
   - Risco de regressão em mudanças

2. **proposal-service.ts (47KB)**
   - Toda lógica de propostas em um arquivo
   - Acoplado com pricing, validação, PDF

3. **Sem isolamento de tenant verificado**
   - Queries dependem de `userId` passado
   - Sem row-level security no DB

### P1 - Importantes

1. **Busca não otimizada**
   - Usa LIKE/ILIKE em campos de texto
   - Sem índices GIN para full-text search
   - Sem semantic search em produção

2. **Duplicação de código**
   - Landing pages: `enterprise-landing/` vs `enterprise-landing-v3/`
   - Radar em 3 locais diferentes
   - Autenticação fragmentada

3. **Dashboard não operacional**
   - Mostra métricas, não ações
   - Sem "O que fazer hoje"

### P2 - Melhorias

1. **8 diretórios de ferramentas IA não utilizados**
2. **Hooks em lib/ ao invés de hooks/ centralizado**
3. **Storage e contexts vazios**

---

## 7. TECHNICAL DEBT

### Código Morto

| Item | Local | Ação |
|------|-------|------|
| Landing pages duplicadas | `app/enterprise-landing*` | Consolidar |
| Configs IA órfãos | `.agent`, `.agents`, `.qoder`, etc | Remover |
| Arquivos backup | `deploy.sh.bak` | Remover |
| Diretórios vazios | `tmp/`, `test-results/` | Limpar |

### Duplicação

| Item | Locais | Ação |
|------|--------|------|
| Radar | components/radar, server/services/radar, lib/radar | Consolidar |
| Auth | app/login, app/admin-login, server/auth, components/auth | Unificar |
| Analysis | app/analyses, components/analyses, server/services/analysis | Reorganizar |

### Serviços Grandes (>50KB)

| Arquivo | Tamanho | Ação |
|---------|---------|------|
| analysis-service.ts | 154KB | Dividir em serviços especializados |
| radar-analysis-pipeline.ts | 60KB | Extrair estágios |
| price-intelligence-service.ts | 50KB | Separar fontes de preço |
| proposal-service.ts | 47KB | Dividir por responsabilidade |

---

## 8. UX AUDIT

### Problemas Identificados

1. **Dashboard não responde "O que fazer agora?"**
   - Mostra números, não ações
   - Sem priorização de tarefas

2. **Densidade inadequada**
   - Cards grandes desperdiçam espaço
   - Informações críticas escondidas

3. **Navegação fragmentada**
   - Usuário precisa navegar em múltiplas telas
   - Sem contexto unificado por oportunidade

4. **Responsividade limitada**
   - Desktop ok, mobile frágil
   - Sem adaptação progressiva

### Referências de UX Desejadas

- Linear (densidade + clareza)
- Stripe (hierarquia visual)
- Raycast (command palette)
- Bloomberg (densidade de dados)

---

## 9. SEARCH AUDIT

### Estado Atual

| Aspecto | Status | Nota |
|---------|--------|------|
| Full-text | 🔁 | Usa LIKE/ILIKE |
| Fuzzy | ❌ | Não implementado |
| Semantic | 🔁 | Embeddings existem mas não usados |
| Ranking | ✅ | Scoring 0-10 |
| Filtros | ✅ | Funcionais |
| Global Search | ❌ | Não existe |

### Problemas

1. **Sem índices GIN** para busca textual
2. **Sem normalização** de acentos em queries
3. **Sem sinônimos** para termos de licitação
4. **Sem query expansion** para CATMAT/CATSER

### Recomendação

Implementar arquitetura híbrida:
- BM25 para lexical
- Vector search para semantic
- Business rules para ranking

---

## 10. DATA QUALITY AUDIT

### Problemas Identificados

1. **Sem proveniência de dados**
   - Não rastreia fonte original
   - Não detecta conflitos entre fontes

2. **Deduplicação frágil**
   - Baseada em campos únicos
   - Não lida com variações de escrita

3. **Sem histórico de alterações**
   - Campos críticos sobrescritos
   - Sem audit trail de valores

### Campos Faltantes por Entidade

```
Opportunity:
- source (PNCP, Compras.gov, etc)
- sourceId
- sourceUrl
- retrievedAt
- confidence

Price:
- sourceType (contrato, proposta, cotação)
- sourceId
- validUntil
- confidence
```

---

## 11. SECURITY AUDIT

### Verificações Necessárias

| Item | Status | Risco |
|------|--------|-------|
| Tenant Isolation | 🔁 Verificar | Alto |
| SQL Injection | ✅ Prisma | Baixo |
| XSS | 🔁 Verificar | Médio |
| CSRF | ✅ Next.js | Baixo |
| Auth | ✅ Custom | Médio |
| API Keys | 🔁 Hardcoded? | Médio |

### Ações Necessárias

1. Audit de todas as queries Prisma para `userId`
2. Verificar secrets hardcoded
3. Implementar rate limiting
4. Adicionar audit logging crítico

---

## 12. PERFORMANCE AUDIT

### Frontend

| Métrica | Estado | Meta |
|---------|--------|------|
| Bundle Size | 🔁 Audit | < 500KB |
| LCP | 🔁 Medir | < 2s |
| TTI | 🔁 Medir | < 3s |

### Backend

| Métrica | Estado | Meta |
|---------|--------|------|
| API Latency P95 | 🔁 Medir | < 500ms |
| DB Queries N+1 | 🔁 Audit | Zero |
| Cache Hit Rate | 🔁 Medir | > 80% |

---

## 13. CURRENT STRENGTHS

### O Que Está Bom

1. **Arquitetura Base Sólida**
   - Next.js App Router moderno
   - Prisma com schema bem estruturado
   - Separação frontend/backend

2. **Radar Funcional**
   - Integração PNCP funcionando
   - Múltiplos conectores estaduais
   - Scoring com explicabilidade

3. **Cobertura de Testes**
   - 87 arquivos de teste
   - Vitest configurado

4. **Infraestrutura**
   - Neon PostgreSQL
   - Upstash Redis
   - Deploy automatizado

---

## 14. MISSING CAPABILITIES

### Gap Analysis por Domínio

| Domínio | Gap | Prioridade |
|---------|-----|------------|
| **Command Center** | Dashboard não operacional | P0 |
| **Contratos** | UI inexistente | P1 |
| **Execução** | Não implementado | P1 |
| **Entregas** | Não implementado | P1 |
| **Financeiro** | Apenas billing SaaS | P1 |
| **Suppliers** | Apenas contatos | P2 |
| **Catálogo** | Básico | P2 |
| **Global Search** | Não existe | P2 |
| **Analytics** | Básico | P3 |

---

## 15. TARGET PRODUCT ARCHITECTURE

### Estrutura de Domínios Proposta

```
HOME (Command Center)
├── HOJE
│   ├── Ações pendentes
│   └── Calendário do dia
├── PRIORIDADES
│   ├── Propostas vencendo
│   ├── Entregas próximas
│   └── Contratos com alerta
└── RESUMO
    ├── Oportunidades (valor potencial)
    ├── Financeiro (a faturar, a receber)
    └── Win rate

OPORTUNIDADES
├── Feed (alta densidade)
├── Filtros profissionais
├── Workspace por oportunidade
└── Matching inteligente

PIPELINE
├── Kanban com estados corretos
├── Transições validadas
└── Métricas de conversão

PROPOSTAS
├── Workspace integrado
├── Custos e margem
├── Templates
└── Versionamento

CATÁLOGO
├── Produtos/Serviços
├── Preços históricos
└── Fornecedores

CONTRATOS
├── Workspace
├── Ordens/Empenhos
├── Saldo
└── Documentos

EXECUÇÃO
├── Pedidos
├── Compras
├── Entregas
└── Logística

FINANCEIRO
├── A faturar
├── Faturado
├── A receber
├── Recebido
└── Margem real

ANALYTICS
├── Funil
├── Win/Loss
├── Margem
└── Insights automáticos
```

---

## 16. ROADMAP

### FASE 0 — ESTABILIZAÇÃO (1-2 semanas)

- [ ] Remover código morto (configs IA, backups)
- [ ] Consolidar landing pages
- [ ] Audit de segurança (tenant isolation)
- [ ] Corrigir bugs críticos

### FASE 1 — FUNDAÇÃO (2-3 semanas)

- [ ] Reorganizar serviços grandes
- [ ] Implementar audit logging
- [ ] Criar índices de busca
- [ ] Padronizar design system

### FASE 2 — COMMAND CENTER (2-3 semanas)

- [ ] Redesenhar Home como Command Center
- [ ] Implementar "O que fazer hoje"
- [ ] Adicionar prioridades visuais
- [ ] Criar alertas acionáveis

### FASE 3 — SEARCH INTELLIGENCE (3-4 semanas)

- [ ] Implementar full-text search com GIN
- [ ] Adicionar fuzzy matching
- [ ] Integrar semantic search
- [ ] Criar Global Search (⌘K)

### FASE 4 — COMMERCIAL ENGINE (4-6 semanas)

- [ ] Refatorar proposal-service
- [ ] Criar Cost Engine
- [ ] Implementar Supplier Intelligence
- [ ] Integrar Price Intelligence

### FASE 5 — POST-WIN OPERATIONS (6-8 semanas)

- [ ] Contract Workspace
- [ ] Order/Compra management
- [ ] Delivery tracking
- [ ] Document management

### FASE 6 — FINANCIAL OPERATIONS (4-6 semanas)

- [ ] Invoicing
- [ ] Receivables
- [ ] Margin tracking
- [ ] Cash flow visibility

---

## 17. QUICK WINS

| Ação | Impacto | Esforço | ROI |
|------|---------|---------|-----|
| Remover código morto | Limpeza | 1 dia | Alto |
| Consolidar landing pages | Menos confusão | 2 dias | Médio |
| Criar índices GIN | Performance busca | 1 dia | Alto |
| Adicionar "Próxima ação" no card | UX | 1 dia | Alto |
| Implementar Global Search básico | Produtividade | 3 dias | Alto |

---

## 18. THINGS NOT TO BUILD

Baseado no MASTER PROMPT, explicitamente fora de escopo:

1. **Sistema de lances** - Tratado em projeto separado
2. **Monitoramento automático pós-sessão** - Futuro
3. **AI Lab interno** - Serviço externo
4. **ERP logístico completo** - Fora do core
5. **Contabilidade** - Integração com ERPs existentes

---

## 19. PRÓXIMOS PASSOS

1. **Validar achados** com código real (não documentação)
2. **Priorizar quick wins** para valor imediato
3. **Criar spike** para Command Center
4. **Definir métricas** de sucesso por fase

---

*Documento gerado como parte da auditoria inicial do sistema.*
*Próxima etapa: Validação com código fonte.*
