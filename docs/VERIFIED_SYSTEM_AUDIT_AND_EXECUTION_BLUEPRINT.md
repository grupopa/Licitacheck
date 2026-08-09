# VERIFIED SYSTEM AUDIT & EXECUTION BLUEPRINT

> **Data:** 08/08/2026
> **Status:** VERIFICADO - Substitui AUDITORIA_SISTEMA_PROCUREMENT_OS.md
> **Metodologia:** Código fonte + Fluxo real + Schema + Rotas + Testes
> **Última Atualização:** P0-1 e P0-2 CORRIGIDOS (08/08/2026 22:36)

---

## 1. EXECUTIVE SUMMARY

### Estado Real do Sistema

O Licitacheck é um sistema maduro de procurement com arquitetura bem estruturada. Após validação rigorosa contra o código, **muitas conclusões da auditoria inicial estavam incorretas**.

| Métrica | Valor |
|---------|-------|
| Arquivos TypeScript/TSX | ~1.252 |
| Models Prisma | 89 |
| Enums | 57 |
| Schema | 2.670 linhas |
| Testes | 87 arquivos |
| Conectores Radar | 23+ |

### Classificação Geral Pós-Validação

| Área | Estado | Nota |
|------|--------|------|
| Arquitetura Base | ✅ MANTER | Next.js App Router, estrutura sólida |
| Radar/Busca | ✅ EXCELENTE | Semantic search ativo, 17+ conectores |
| Price Intelligence | ✅ ROBUSTO | 5 providers, matching engine, IQR outliers |
| Pipeline/Proposals | ✅ FUNCIONAL | Coeso, UI maduro |
| Tenant Isolation | ❌ **P0 CRÍTICO** | 2 vulnerabilidades IDOR |
| Command Center | ✅ BOM | 10/14 elementos acionáveis |
| Contract Module | ❌ NÃO EXISTE | Models, services e APIs desabilitados |
| Execution Domain | ❌ NÃO EXISTE | Não implementado |
| Financial Ops | ❌ NÃO EXISTE | Apenas billing SaaS |

---

## 2. WHAT CHANGED FROM INITIAL AUDIT

### Correções à Auditoria Inicial

| Afirmação Original | Status | Evidência | Correção |
|-------------------|--------|-----------|----------|
| **Search** |
| "Semantic search não utilizado" | ❌ INCORRETO | Embeddings ativos, HNSW index existe, pipeline completo | Sistema possui arquitetura híbrida lexical + semantic + AI reranking |
| "Ausência de fuzzy" | ❌ INCORRETO | Bigram matching implementado | Extrai bigrams e busca frases completas |
| "Ausência de normalização" | ❌ INCORRETO | Normalização completa existe | Acentos, lowercase, stopwords, aliases geográficos |
| "Usa LIKE/ILIKE" | ⚠️ Parcial | Usa `contains` Prisma | Gera LIKE, mas campo já normalizado |
| "Falta de GIN" | ✅ CORRETO | Confirmado | Falta índice GIN para trigram |
| **Price Intelligence** |
| "Precisa de HDR" | ❌ INCORRETO | 5 providers ativos | PNCP, ComprasGov, Retail, Manual, Internal |
| "Confidence não existe" | ❌ INCORRETO | Implementado por fonte | Confidence 0.42-0.95 por fonte |
| "CATMAT limitado" | ❌ INCORRETO | Usado em matching | Score +18 para match CATMAT/CATSER |
| "Outliers não tratados" | ❌ INCORRETO | IQR implementado | detectOutliers() com Q1/Q3/IQR |
| **Proposal Service** |
| "Monolítico 47KB" | ❌ INCORRETO | Responsabilidades bem definidas | CRUD + Workspace + Suggestions coesos |
| "Refatorar todo" | ❌ INCORRETO | Apenas extrair PDF | PDF generation = 27% do código |
| **Dashboard** |
| "Mostra números, não ações" | ❌ INCORRETO | 10/14 elementos acionáveis | KPIs com links, prioridades com CTAs |
| "GoldenPathBanner não existe" | ❌ INCORRETO | Existe mas não integrado | Componente pronto, só falta ativar |
| **Contracts** |
| "Models existem, UI incipiente" | ⚠️ Parcial | Models NÃO existem | Services retornam null, APIs 503 |
| **Company Profile** |
| "Não existe" | ❌ INCORRETO | Existe UserBusinessProfile | 35+ referências, sincronização CNPJ ativa |

### Validações Confirmadas

| Afirmação | Status | Evidência |
|-----------|--------|-----------|
| Tenant isolation parcialmente comprometido | ✅ CONFIRMADO | 2 vulnerabilidades IDOR críticas |
| Contract não existe | ✅ CONFIRMADO | Models, services, APIs desabilitados |
| Pipeline tem 15 stages | ✅ CONFIRMADO | Enum completo, Kanban usa 6 colunas |
| Dashboard/Início duplicados | ✅ CONFIRMADO | Mesmo componente usado em ambos |

---

## 3. SECURITY FINDINGS

### Vulnerabilidades CRÍTICAS (P0)

> **⚠️ STATUS: P0-1 e P0-2 CORRIGIDOS** (08/08/2026)
> - Correção aplicada em `app/api/multi-agent-analysis/route.ts`
> - Correção aplicada em `app/api/opportunities/[id]/ai-chat/route.ts`
> - Testes de regressão criados: `tests/p0-security-idor-fixes.test.ts`
> - **14/14 testes passando**

#### ACHADO P0-1: ~~Multi-Agent Analysis Sem Validação de Propriedade~~ → ✅ CORRIGIDO

**Severity:** CRÍTICO
**Endpoint:** `POST/GET/DELETE /api/multi-agent-analysis`
**Evidence:** `app/api/multi-agent-analysis/route.ts:18-133`

**Problema:**
```typescript
// Apenas autentica, NÃO valida se analysisId pertence ao usuário
const { analysisId } = parsed.data;
const service = new MultiAgentAnalysisService(config);
await service.executeFullAnalysis({ analysisId, config, context });
// ❌ SEM VALIDAÇÃO: userId não verificado
```

**Fluxo de Ataque:**
1. Atacante obtém `analysisId` válido (ex: `clxxxxxxxxxx`)
2. POST para `/api/multi-agent-analysis` com `{ "analysisId": "clxxxxxxxxxx" }`
3. Sistema executa análise de outro usuário

**Impacto:**
- Execução de análises de IA em nome de outros
- Consumo indevido de quotas/créditos
- Acesso a dados sensíveis de análise

**Remediação:** ✅ IMPLEMENTADA
```typescript
// Arquivo: app/api/multi-agent-analysis/route.ts
// Validação adicionada em POST, GET e DELETE
import { validateAnalysisOwnership } from "@/server/security/ownership-validator";

// P0 SECURITY: Validate ownership before any operation
const ownershipCheck = await validateAnalysisOwnership({
  analysisId,
  userId: user.id
});

if (!ownershipCheck.valid) {
  return ownershipCheck.response;
}
```

---

#### ACHADO P0-2: ~~AI-Chat Sem Validação de Propriedade~~ → ✅ CORRIGIDO

**Severity:** CRÍTICO
**Endpoint:** `GET/POST /api/opportunities/[id]/ai-chat`
**Evidence:** `app/api/opportunities/[id]/ai-chat/route.ts:30-139`

**Problema:**
```typescript
// Passa userId mas service não valida se analysis pertence
const result = await askPipelineChat({
  analysisId: id,  // ❌ id não validado como pertencente a user
  userId: user.id,
  message: payload.message,
});
```

**Impacto:**
- Acesso a histórico de chat de outros usuários
- Exposição de estratégia comercial
- Consumo indevido de quotas de IA

**Remediação:** ✅ IMPLEMENTADA
```typescript
// Arquivo: app/api/opportunities/[id]/ai-chat/route.ts
// Validação adicionada em GET e POST
import { validateOpportunityAccess } from "@/server/security/ownership-validator";

// P0 SECURITY: Validate access to this opportunity/analysis
const accessCheck = await validateOpportunityAccess({
  opportunityId: id,
  userId: user.id
});

if (!accessCheck.valid) {
  return accessCheck.response;
}
```

**Arquivo criado:** `server/security/ownership-validator.ts`
- `validateAnalysisOwnership()` — para Analysis
- `validateOpportunityAccess()` — para Opportunity
- Select minimal: `id`, `userId` apenas
- Respostas genéricas (não expõem detalhes internos)

---

### Fluxos Corretamente Implementados ✅

As seguintes rotas implementam corretamente a verificação de `userId`:

| Área | Endpoint | Validação |
|------|----------|-----------|
| Propostas | `GET/PUT /api/opportunities/[id]/proposal` | `getProposalWorkspace(user.id, id)` |
| Anexos | `/api/opportunities/[id]/attachments` | `findFirst({ where: { id, userId } })` |
| AI Report | `/api/ai-report-check/[id]` | `if (analysis.userId !== userId)` |
| Pricing Jobs | pricing-engine.ts | `findFirst({ where: { analysisId, userId } })` |
| Feedback | analysis-service.ts | `findFirst({ where: { analysisId, userId } })` |

---

## 4. SEARCH ARCHITECTURE (VERIFIED)

### Pipeline Completo

```
USER QUERY: "notebook dell SP"
         ↓
┌─────────────────────────────────────────────┐
│         QUERY INTERPRETATION               │
│  ┌─────────────────┐  ┌─────────────────┐ │
│  │  DETERMINISTIC   │  │  AI INTERPRETATION│
│  │  - Extract UF   │  │  - Parse com LLM  │ │
│  │  - Extract Moda  │  │  - Extract entities│ │
│  │  - Extract City │  │  - Clean terms    │ │
│  │  - Stopwords    │  │                  │ │
│  └────────┬────────┘  └────────┬────────┘ │
│           └──────────┬─────────┘          │
│                      ↓                     │
│         { queryTerms, uf, city, modality }│
└─────────────────────┬─────────────────────┘
                      │
    ┌─────────────────┼─────────────────┐
    ↓                 ↓                 ↓
┌───────────┐  ┌──────────────┐  ┌──────────────┐
│ SEMANTIC  │  │   KEYWORD    │  │  ITEM SEARCH │
│  (Vector) │  │  (Contains)  │  │ (CATMAT/CSSER)│
├───────────┤  ├──────────────┤  ├──────────────┤
│Embedding: │  │queryTextNorm │  │normalizedDesc │
│"notebook"│  │  CONTAINS   │  │  CONTAINS    │
│  vs      │  │  'notebook' │  │  'notebook'  │
│"dell"    │  │  + 'dell'   │  │  + 'dell'    │
│          │  │  (AND)      │  │  + bigrams   │
└─────┬────┘  └──────┬───────┘  └──────┬───────┘
      └──────────────┴──────────────────┘
                     ↓
┌─────────────────────────────────────────────┐
│              FILTER + MERGE                  │
│    UF, City, Modality, Date, Status, CNPJ  │
└─────────────────────┬─────────────────────┘
                      ↓
┌─────────────────────────────────────────────┐
│                  SCORING                    │
│  ┌─────────────────┐    ┌────────────────┐  │
│  │  LEXICAL SCORE  │    │  AI RERANKING   │  │
│  │  - Object: 2.2  │    │  (OpenAI/etc)  │  │
│  │  - CaseName: 1.8│    │                │  │
│  │  - Bigram: +1.5 │    │  78% AI       │  │
│  │  - Opening: +0.8 │    │  22% Lexical   │  │
│  └─────────────────┘    └────────────────┘  │
└─────────────────────┬─────────────────────┘
                      ↓
┌─────────────────────────────────────────────┐
│                  RESULT                      │
│     { items[], total, stats, queryExpansion }│
└─────────────────────────────────────────────┘
```

### Validação das Afirmações

| Afirmação | Status Real | Evidência |
|-----------|-------------|-----------|
| Semantic search implementado | ✅ ATIVO | `semanticSearchRadarOpportunities()` com embeddings |
| HNSW index existe | ✅ ATIVO | `015_hnsw_embedding_index.sql` |
| Bigram matching | ✅ ATIVO | `extractBigrams()` em search helpers |
| Normalização completa | ✅ ATIVO | `normalizeSearchText()` com acentos, lowercase, stopwords |
| Alias geográficos | ✅ ATIVO | `stateAliases` para todos os 27 estados |
| GIN index | ❌ FALTA | Apenas B-tree, leading wildcard não usa índice |

### Lacuna Real Identificada

```sql
-- FALTA ESTE ÍNDICE:
CREATE INDEX CONCURRENTLY IF NOT EXISTS "RadarOpportunityIndex_query_gin_idx"
  ON "RadarOpportunityIndex" 
  USING gin (queryTextNormalized gin_trgm_ops);
```

---

## 5. PRICE INTELLIGENCE (VERIFIED)

### Fontes de Preço

| Fonte | Provider | Status | Confidence |
|-------|----------|--------|------------|
| PNCP Histórico | `PNCPHistoricalProvider` | ATIVO | 0.72 |
| ComprasGov | `ComprasGovProvider` | ATIVO | 0.72 |
| Retail Internet | `RetailPriceProvider` | ATIVO | 0.56-0.58 |
| Cotações Manuais | `ManualQuoteProvider` | ATIVO | 0.95 |
| Histórico Interno | `InternalHistoryProvider` | ATIVO | 0.42-0.88 |

### Matching Engine

**Score Calculation (matching-engine.ts):**
```
Base Score = overlap tokens (8 pts each)
+ Termos obrigatórios (10 pts each)
+ Match unidade (5 pts)
+ CATMAT aderente (+18)
+ CATSER aderente (+18)
+ Atributos técnicos (+6 each)
- Termos banidos (-35)
- Acessório detectado (-40)
- Baixa confiança fonte (-10)
- Referência antiga (-25)

Limiar: score >= 38 AND bannedHits == 0
```

### Confidence Calculation

| Condição | Nível |
|----------|-------|
| >= 15 registros totais, >= 8 sem outliers | ALTA |
| >= 6 registros totais, >= 4 sem outliers | MÉDIA |
| Demais casos | BAIXA |
| Sem dados válidos | INSUFICIENTE |

### Gaps Reais

| Gap | Severidade | Solução |
|-----|------------|---------|
| Sem decay temporal | MÉDIA | Implementar ponderação exponencial por idade |
| Sem ajuste por inflação | MÉDIA | Aplicar deflactor IPCA |
| Scraping retail frágil | MÉDIA | API oficial quando disponível |
| Sem ponderação por volume | BAIXA | Contratos maiores = mais peso |

---

## 6. PROPOSAL SERVICE (VERIFIED)

### Responsibility Map

| Função | Linhas | Responsabilidade | Uso | Recomendação |
|--------|--------|-----------------|-----|--------------|
| `getProposalWorkspace` | 216-305 | Workspace Loading | ✅ SIM | MANTER |
| `upsertProposalProfile` | 455-461 | CRUD Profile | ✅ SIM | MANTER |
| `saveProposalDraft` | 463-543 | CRUD Proposal | ✅ SIM | MANTER |
| `duplicateProposalDraft` | 583-609 | Clone | ✅ SIM | MANTER |
| `generateProposalPdf` | 615-640 | PDF Orchestration | ✅ SIM | MANTER |
| `getProposalSuggestions` | 649-687 | Pricing | ✅ SIM | MANTER |
| `resolveProposalMetadata` | 34-114 | Metadata | ❌ NÃO | AVALIAR |

### Análise de Coesão

**MANTER JUNTOS:**
- CRUD + Workspace + Suggestions (mesmo bounded context)
- Validação + Save + Generation (mesmo fluxo)
- Profile operations (simples, coeso)

**POTENCIALMENTE SEPARÁVEL:**
- PDF Generation (322 linhas = 27% do arquivo)
- Helpers de parsing (65 linhas)

### Conclusão

**proposal-service.ts NÃO é monolítico.** Tem responsabilidades bem definidas e coesas. Apenas extrair PDF generation se houver necessidade específica.

---

## 7. CONTRACT MODULE (VERIFIED)

### Status: MÓDULO NÃO EXISTE

| Componente | Status | Evidência |
|-----------|--------|-----------|
| Models Contract | ❌ NÃO EXISTEM | Schema não contém `Contract`, `ContractItem`, etc. |
| Services | ❌ DESABILITADOS | `contract-service.ts` retorna `null` |
| APIs | ❌ 503 | `/api/contracts/[opportunityId]` retorna 503 |
| UI | ⚠️ CASCA VAZIA | Componentes existem mas não funcionam |

### O Que Funciona

| Funcionalidade | Status | Endpoint |
|---------------|--------|----------|
| Recebimento Contratual | ✅ ATIVO | `/ferramentas/recebimento` |
| Radar Contratos Vencendo | ✅ ATIVO | `/api/intelligence/expiring-contracts` |
| PostDecisionStatusCard | ✅ ATIVO | Integra com pipeline |

### Recomendação

**CONSTRUIR DO ZERO.** Componentes UI existentes são "casca vazia" sem backend. Services desabilitados. Criar schema correto desde o início.

---

## 8. PIPELINE STATUS (VERIFIED)

### Enum (15 stages)

```
NOVA_OPORTUNIDADE ──┬── EM_TRIAGEM ─── EM_ANALISE ─── APROVADA ──► PROPOSTA_ENVIADA
                   │                                              │
DESCARTADA ◄───────┼── FAILED ────────────────────────────► RESULTADO_LICITACAO
                   │                                              │
                   └── ACOMPANHAMENTO ────────────────────► GANHA ──► EM_ENTREGA
                                                                     │
PERDIDA ◄─────────────────────────────────────────────────────────────┼──► CONTRATADA
                                                                              │
FINALIZADA ◄───────────────────────────────────────────────────────────────► HOMOLOGADA
```

### Kanban UI (6 colunas)

| Coluna | Stage(s) | Status |
|--------|----------|--------|
| Análise | EM_ANALISE | ✅ |
| Vamos Participar | APROVADA | ✅ |
| Proposta Enviada | PROPOSTA_ENVIADA | ✅ |
| Aguardando Resultado | RESULTADO_LICITACAO | ✅ |
| Ganhou | GANHA | ✅ |
| Em Execução | EM_ENTREGA+ | ✅ |

### Gaps Identificados

| Gap | Severidade |
|-----|------------|
| `ACOMPANHAMENTO` existe mas não usado no Kanban | MÉDIA |
| `PERDIDA` existe mas não aparece | MÉDIA |
| `EM_ENTREGA` vs `CONTRATADA` parecem redundantes | BAIXA |
| Status Legados: `FAILED`, `ACOMPANHAMENTO` | BAIXA |

---

## 9. COMMAND CENTER (VERIFIED)

### Inventário do Dashboard

| Elemento | Classificação | Status |
|----------|--------------|--------|
| Header Botões | ACTIONABLE | ✅ OK |
| KPI: Novas oportunidades | ACTIONABLE | ✅ OK |
| KPI: Prazos críticos | ACTIONABLE | ✅ OK |
| KPI: Sessões hoje | ACTIONABLE | ✅ OK |
| KPI: Propostas pendentes | ACTIONABLE | ✅ OK |
| KPI: Documentos vencendo | ACTIONABLE | ✅ OK |
| Prioridades de Hoje | ACTIONABLE | ✅ Excelente |
| Oportunidades Radar | ACTIONABLE | ✅ OK |
| Agenda de Hoje | ACTIONABLE | ✅ OK |
| Alertas Importantes | ACTIONABLE | ✅ OK |
| Saudação | INFORMATIONAL | ⚠️ Reduzir |
| Pipeline Chart | INFORMATIONAL | ⚠️ Mover |
| "Rotina sob controle" | DECORATIVE | ❌ Remover |
| GoldenPathBanner | MISSING | ✅ Existe mas não integrado |

### Conclusão

**Dashboard é majoritariamente acionável (10/14).** A estrutura é boa. Oportunidades:
1. Integrar GoldenPathBanner
2. Minimizar saudação
3. Padronizar empty states
4. Diferenciar `/inicio` de `/dashboard` (são duplicados)

---

## 10. COMPANY PROFILE (VERIFIED)

### Modelo Existente

**UserBusinessProfile** (35+ referências)
- cnpj, companyName, tradeName
- primaryCnaeCode, secondaryCnaeCodes
- keywordHints, areasOfExpertise
- averageTicketValueCents, minimumMarginPercent
- operationalCapacity
- preferredAgencies, restrictedAgencies, avoidedKeywords
- profileEmbedding (vector 1536)

### O Que Está Funcional

| Campo | Status | Observação |
|-------|--------|-----------|
| Sincronização CNPJ | ✅ ATIVO | APIs CNPJ.ws, BrasilAPI, ComprasNet |
| keywordHints | ✅ USADO | Em matching |
| areasOfExpertise | ✅ USADO | Em scoring |
| avoidedKeywords | ✅ USADO | Em deal-breakers |
| profileEmbedding | ✅ USADO | Semantic search |

### O Que Falta (UI)

| Campo | Status | Onde Configurar |
|-------|--------|-----------------|
| areasOfExpertise | ❌ SEM UI | - |
| averageTicketValueCents | ❌ SEM UI | - |
| operationalCapacity | ❌ SEM UI | - |
| preferredAgencies | ❌ SEM UI | - |
| restrictedAgencies | ❌ SEM UI | - |
| avoidedKeywords | ❌ SEM UI | - |

### O Que Não Existe

| Item | Status |
|------|--------|
| Catálogo interno de produtos | ❌ |
| Histórico de contratações | ❌ |
| Marcas/fabricantes representados | ❌ |
| Fornecedores próprios | ❌ |

---

## 11. DATA MODEL FINDINGS

### Models Órfãos (Pouco ou Sem Uso)

| Model | Usos | Recomendação |
|-------|------|--------------|
| `RuleActionLog` | 1 | Avaliar exclusão |
| `WebhookLog` | 1 | Avaliar exclusão |
| `EditalRawExtraction` | 1 | Avaliar exclusão |
| `NotificationLog` | 1 | Avaliar exclusão |
| `ScoreHistory` | 2 | Avaliar exclusão |
| `KitHistory` | 2 | Avaliar exclusão |
| `MunicipioCertidaoLink` | 2 | Verificar uso |
| `HistoricalPriceRecord` | 2 | Verificar uso |

### Problemas de Nomenclatura

| Model | Problema |
|-------|----------|
| `ScoreHistory` | Campos em português: `oportunidadeId`, `usuarioId`, `risco` |
| `KitHistory` | Campos em português: `oportunidadeId`, `empresaId` |
| `RuleActionLog` | Campos em português: `executadoEm` |
| `WebhookSubscription` | Timestamps em português: `criadoEm`, `atualizadoEm` |

### Inconsistências de Timestamps

| Pattern | Count |
|---------|-------|
| Models com `createdAt` + `updatedAt` | ~70 |
| Models com timestamps customizados | ~5 |
| Models sem timestamps | ~4 |

### Bounded Contexts

| Context | Models | Status |
|---------|--------|--------|
| Identity | User, Session, OAuth | ✅ |
| Radar | OpportunityIndex, Item, Sync | ✅ |
| Company | BusinessProfile, Certidões | ✅ |
| Analysis | Analysis, Documents, Requirements | ✅ |
| Proposal | Proposal, ProposalItem, Profile | ✅ |
| Pricing | PriceReference, Suggestion, Job | ✅ |
| Contract | **NONE** | ❌ |
| Execution | **NONE** | ❌ |
| Financial (cliente) | **NONE** | ❌ |

---

## 12. RADAR SWOT

### Forças (Vantagens Competitivas)

1. **Score de Órgão com 11 fontes** - Único no mercado
   - IFGF, CAPAG, CEIS, CNEP, Restos a Pagar, Litígios, TSE
   - Score consolidado: fiscal*0.55 + operacional*0.45

2. **17+ Conectores Estaduais** - Cobertura ampla
   - SC, AL, DF, MA, PI, TO, MT, RO, MG, BA, PA, PE, PB, AM, RS, SE, RJ, ES
   - Licitar Digital, Paradigma (Fiemg/Firjan/Fiergs)

3. **Semantic Search Ativo** - HNSW index
   - Embeddings de 1536 dimensões
   - Similaridade por cosseno

4. **Enrichment Robusto** - CATMAT/CATSER
   - Detecção de requisitos (marca, amostra, garantia)

### Fraquezas

1. **Dedup não mergeia** - Identifica mas não trata duplicatas STRONG
2. **Sync 12h latência** - Oportunidade pode fechar antes de aparecer
3. **10 estados sem conector** - SP, PR, CE = grandes mercados
4. **Cache não distribuído** - Reinício limpa cache em memória
5. **Filtro de modalidade desabilitado** - Feature incompleta

### Oportunidades

1. **Webhooks PNCP** - Sync real-time
2. **Conector SP/BEC** - Maior mercado do Brasil
3. **Dedup automático** - Merge STRONG
4. **Feedback loop** - Scoring evolui com usuário
5. **Redis cache** - Multi-instância

### Ameaças

1. **PNCP muda API** - Conectores quebram
2. **Concorrente implementa score de órgão** - Copy do diferencial
3. **Table bloat** - Sem VACUUM automático

---

## 13. QUICK WINS (VALIDADOS)

| # | Ação | Impacto | Esforço | Evidência |
|---|------|---------|---------|-----------|
| 1 | **CORRIGIR P0-1** Multi-agent analysis | Segurança | 1h | `route.ts:18-133` |
| 2 | **CORRIGIR P0-2** AI-chat | Segurança | 1h | `route.ts:30-139` |
| 3 | **Adicionar GIN index** | Performance busca | 1h | `schema.prisma:1174-1178` |
| 4 | **Integrar GoldenPathBanner** | UX | 2h | `components/dashboard/golden-path-banner.tsx` |
| 5 | **Unificar /inicio e /dashboard** | Manutenção | 2h | Duplicação identificada |

---

## 14. EXECUTION ROADMAP

> **DOCUMENTOS CRIADOS:**
> - `POST_WIN_DOMAIN_BLUEPRINT.md` — Modelo de domínio pós-vitória
> - `tests/p0-security-idor-fixes.test.ts` — Testes de regressão P0 (14 testes)

### FASE 0: SEGURANÇA CRÍTICA ✅ CONCLUÍDA

| Item | Goal | Scope | Risk | Success Metric |
|------|------|-------|------|----------------|
| **P0-1 Fix** | ✅ CORRIGIDO | Validação userId em POST/GET/DELETE | BAIXO | 14 testes passando |
| **P0-2 Fix** | ✅ CORRIGIDO | Validação access em GET/POST | BAIXO | 14 testes passando |

**Dependencies:** Nenhuma ✅
**Database Impact:** Nenhum ✅
**Testing:** ✅ Testes de regressão em `tests/p0-security-idor-fixes.test.ts` (14/14)

---

### FASE 1: FUND AÇÃO

| Item | Goal | Scope | Out of Scope |
|------|------|-------|--------------|
| **Adicionar GIN index** | Performance busca textual | `queryTextNormalized gin_trgm_ops` | - |
| **Integrar GoldenPathBanner** | Dashboard mais útil | Componente existente | Redesign completo |
| **Unificar pages duplicadas** | Manutenção | /inicio + /dashboard | - |
| **UI Company Profile** | Permitir configurar perfil | Campos existentes | Novos campos |

**Dependencies:** FASE 0
**Database Impact:** 1 novo índice
**Testing:** Performance benchmarks

---

### FASE 2: RADAR EXCELLENCE

| Item | Goal | Scope | Out of Scope |
|------|------|-------|--------------|
| **Dedup merge** | Eliminar duplicatas STRONG | Lógica de merge | Dedup PROBABLE |
| **Conector SP/BEC** | Cobertura SP | Integrar BEC | Outros estados |
| **Feedback loop scoring** | Scoring evolui | Usar feedback para ajustar pesos | - |
| **Redis cache** | Cache distribuído | Substituir Map | - |

**Dependencies:** FASE 1
**Database Impact:** Novo campo para dedup merge
**Testing:** A/B test de scoring

---

### FASE 3: CONTRACT FOUNDATION

| Item | Goal | Scope | Out of Scope |
|------|------|-------|--------------|
| **Schema Contract** | Criar modelos | Contract, ContractItem, ContractDelivery, ContractFinancial | UI completa |
| **Services básicos** | CRUD contrato | Create, Read, Update | Workflow completo |
| **API Contracts** | Habilitar endpoints | GET, POST, PUT | Delete, Archive |

**Dependencies:** FASE 1
**Database Impact:** 4 novos models + migrations
**Testing:** Unit tests para services

---

### FASE 4: EXECUTION DOMAIN

| Item | Goal | Scope | Out of Scope |
|------|------|-------|--------------|
| **Empenho tracking** | Registrar empenhos | Create, list, status | Integração API governo |
| **Entrega tracking** | Acompanhar entregas | Create, update, approve | Logística completa |
| **Faturamento** | Emitir notas | Create, list | Integração SEFAZ |

**Dependencies:** FASE 3
**Database Impact:** Models de execution
**Testing:** Integração com workflow real

---

### FASE 5: FINANCIAL OPERATIONS

| Item | Goal | Scope | Out of Scope |
|------|------|-------|--------------|
| **A faturar** | Controle de faturamento | Criar fatura, track status | Contabilidade |
| **A receber** | Contas a receber | Registro, follow-up | Cobrança automática |
| **Margem real** | Cálculo de margem | Por contrato, por período | BI completo |

**Dependencies:** FASE 4
**Database Impact:** Models financeiros
**Testing:** Validação de cálculos

---

## 15. PRODUCT DIFFERENTIATORS

### O Que Nenhum Concorrente Faz Bem

1. **Score de Órgão com 11 fontes**
   - IFGF, CAPAG, CEIS, CNEP, Restos a Pagar, Litígios, TSE, Pagamento
   - Dados públicos consolidados que ninguém aggregated

2. **Jornada Completa**
   - Radar → Análise → Proposta → Contrato → Entrega → Faturamento → Recebimento
   - Nenhum concorrente cobre tudo

3. **Semantic Search + Matching**
   - Embeddings para busca por similaridade
   - Perfil de empresa para matching inteligente

4. **Data Flywheel**
   ```
   Usuário usa sistema
        ↓
   Sistema aprende categorias, produtos, fornecedores, preços
        ↓
   Matching melhora → Sugestões melhoram → Mais uso
        ↓
   Mais dados → Ciclo virtuoso
   ```

---

## 16. RISKS

| Risk | Severity | Mitigation |
|------|----------|------------|
| P0 vulnerabilities em produção | CRÍTICO | Corrigir imediatamente |
| PNCP muda API | ALTO | Conectores resilientes |
| Table bloat | MÉDIO | VACUUM agendado |
| Conectores estaduais quebram | MÉDIO | Monitoramento + fallback |

---

## 17. OUT OF SCOPE (ESTA FASE)

- Robô de lances
- Automação de disputa pós-sessão
- AI Lab (outro projeto)
- Reconstrução de análise-service.ts (AI Lab)
- Contabilidade completa
- ERP logístico

---

## 18. PRÓXIMOS PASSOS

> **✅ ETAPA ANTERIOR CONCLUÍDA:** Domain Blueprint v3 + Dedup Diagnostic
> **Data:** 2026-08-08

### Documentos Entregues

| Documento | Status | Descrição |
|-----------|--------|-----------|
| POST_WIN_DOMAIN_BLUEPRINT_v3.md | ✅ COMPLETO | 19 questões respondidas, 20 modelos validados |
| DEDUP_DIAGNOSTIC.md | ✅ COMPLETO | Análise de STRONG vs PROBABLE, estratégias de merge |
| GIN Migration | ⏳ PENDENTE | Banco local offline, verificar em staging |

### GATES STATUS

| Gate | Descrição | Status |
|------|-----------|--------|
| Gate 1 | Sem ambiguidade no domínio | ✅ PASS |
| Gate 2 | GIN migration validado | ⏳ PENDING (banco offline) |
| Gate 3 | Company Profile afeta matching | ✅ PASS |
| Gate 4 | Sem duplicação entre entidades | ✅ PASS |

### DECISÕES ARQUITETURAIS CHAVE (v3)

| Decisão | Status |
|---------|--------|
| PostWinCase como aggregate root | ✅ APROVADO |
| Instrument como entidade unificada | ✅ APROVADO |
| PurchaseOrderItem ≠ DeliveryItem | ✅ MANTIDOS SEPARADOS |
| InvoiceItem como entidade própria | ✅ APROVADO |
| Invoice simplificado (sem Receivable) | ✅ APROVADO |
| Fluxo Inbound/Outbound explícito | ✅ APROVADO |

### PRÓXIMAS AÇÕES

1. ~~**Company Profile UI**~~ - ✅ IMPLEMENTADO
2. **GIN Migration** - Verificar/executar em staging quando banco disponível
3. **Dedup Merge** - Aguardar validação de estratégia
4. **Contract Schema** - Aguardar aprovação do Domain Blueprint v3

---

## 19. RESULTADO DESTA RODADA (2026-08-08)

### PARTE 1: DOMAIN GATE v3 ✅

| Questão | Status |
|---------|--------|
| Q1: Contagem de models | ✅ Sem otimização artificial |
| Q2: PurchaseOrderItem vs DeliveryItem | ✅ MANTIDOS SEPARADOS |
| Q3: Inbound vs Outbound | ✅ FLUXOS DEFINIDOS |
| Q4: Contract como aggregate root | ❌ PostWinCase é correto |
| Q5: Hierarquia PostWinCase | ✅ VALIDADA |
| Q6: Instrument com type discrimination | ✅ APROVADO |
| Q7: Empenho vs Ordem de Fornecimento | ✅ MANTIDOS SEPARADOS |
| Q8: Ciclo de vida dos itens | ✅ DOCUMENTADO |
| Q9: Rastreabilidade de quantidade | ✅ DEMONSTRADA |
| Q10: Não é WMS | ✅ CONFIRMADO |
| Q11: InvoiceItem necessário | ✅ JUSTIFICADO |
| Q12: Payment allocation | ✅ DIFERIDO (MVP) |
| Q13: Receivable simplificado | ✅ REMOVIDO |
| Q14: Contract type flexibility | ✅ INSTRUMENT |
| Q15: Source of truth | ✅ MATRIZ COMPLETA |
| Q16: Fórmulas | ✅ DEFINIDAS |
| Q17: Impostos | ✅ DOCUMENTADO |
| Q18: Model matrix final | ✅ 20 MODELOS |
| Q19: ERD final | ✅ REPRESENTADO |

### PARTE 2: GIN MIGRATION ⚠️

| Item | Status |
|------|--------|
| Migration arquivo existe | ✅ Sim |
| Extensão pg_trgm | ✅ Necessária |
| Banco local | ❌ Offline |
| Verificação staging | ⏳ Pendente |

### PARTE 3: DEDUP DIAGNOSTIC ✅

| Achado | Status |
|--------|--------|
| STRONG detectado mas não salvo | ⚠️ Identificado |
| PROBABLE salvo como candidate | ✅ Funcionando |
| Estratégia de merge | ⏳ A definir |
| Merge history table | Proposta criada |

### PARTE 4: COMPANY PROFILE UI ✅

| Campo | Backend | UI | Status |
|-------|---------|-----|--------|
| keywordHints | ✅ Usado em matching | ✅ Implementado | ✅ Completo |
| areasOfExpertise | ✅ Usado em scoring | ✅ Implementado | ✅ Completo |
| avoidedKeywords | ✅ Usado em deal-breakers | ✅ Implementado | ✅ Completo |
| averageTicketValueCents | ⚠️ Não usado | ❌ Não fazer | - |
| minimumMarginPercent | ⚠️ Não usado | ❌ Não fazer | - |
| operationalCapacity | ⚠️ Não usado | ❌ Não fazer | - |
| preferredAgencies | ⚠️ Validar uso | ❌ Não fazer | - |
| restrictedAgencies | ⚠️ Validar uso | ❌ Não fazer | - |

**Implementação:**
- API: `app/api/radar/business-profile-matching/route.ts`
- UI: `components/radar/business-profile-matching-panel.tsx`
- Página: `app/settings/matching/page.tsx`
- Testes: `tests/api-business-profile-matching.test.ts` (8 testes)
- Integração com embedding regeneration

---

## 20. FINAL MODEL COUNT: 20 ENTIDADES

*(Resultado da modelagem correta, não um objetivo)*

| Fase | Entidades | Count |
|------|-----------|-------|
| Pré-win (existing) | Opportunity, OpportunityItem, Proposal, ProposalItem | 4 |
| Award (existing) | AwardedItem | 1 |
| Post-win (new) | PostWinCase | 1 |
| Instruments | Instrument | 1 |
| Demand | SupplyOrder, SupplyOrderItem | 2 |
| Procurement | PurchaseOrder, PurchaseOrderItem, InboundReceipt, InboundReceiptItem | 4 |
| Delivery | ExecutionItem, ContractDelivery, ContractDeliveryItem, AcceptanceRecord | 4 |
| Billing | Invoice, InvoiceItem, Payment | 3 |
| Costs | OperationalCost | 1 |
| **TOTAL** | | **20** |

---

*Documento verificado contra código fonte.*
*Data da verificação: 08/08/2026*
*Agentes usados: 10 (Tenant Isolation, Search, Proposal, Price, Contract, Pipeline, Dashboard, Company Profile, Data Model, Radar)*
*P0 corrigido em: 08/08/2026 22:36*
