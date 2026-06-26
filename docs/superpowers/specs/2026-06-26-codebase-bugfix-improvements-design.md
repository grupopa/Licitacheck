# LicitaCheck v2.0 - Correção de Bugs e Melhorias

**Data**: 2026-06-26  
**Autor**: Claude (via brainstorming skill)  
**Status**: Aguardando aprovação

## Resumo Executivo

Correção abrangente de bugs críticos e implementação de melhorias no LicitaCheck, organizada em 5 fases sequenciais:

1. **Correção TypeScript** - 40+ erros que impedem build
2. **Limpeza de Código** - Remover DEBUG logs e console.logs
3. **Reimplementar Bidding** - Restaurar módulo desabilitado
4. **Cobertura de Testes** - Testes unitários para módulos críticos
5. **Investigação AI Lab** - Validar integração externa

**Impacto esperado**: Build funcional, código production-ready, feature completa, cobertura de testes básica.

---

## 1. Contexto e Motivação

### Problemas Identificados

#### 🔴 Críticos (Impedem Build)
- **40+ erros TypeScript** distribuídos em 6 arquivos
- Causa raiz: migração incompleta do schema Prisma (snake_case → camelCase)
- Build quebrada impede deploy e desenvolvimento

#### 🟡 Importantes
- **Módulo de Bidding desabilitado** com TODO explícito (`app/opportunities/bidding/page.tsx:21`)
- **7 DEBUG logs** ativos em produção (analysis-service, ai-lab, radar-pipeline)
- **17 console.log/warn/error** espalhados pelo código

#### 🔵 Melhorias
- Ausência de testes unitários do projeto
- AI Lab potencialmente fora do ar (memória indica 3 dias de problemas)

### Por Que Resolver Tudo Agora?

1. **Build quebrada bloqueia desenvolvimento** - nada pode ser deployado
2. **Débito técnico acumulado** - DEBUG logs e console.* indicam código não finalizado
3. **Feature incompleta** - Bidding foi desabilitado mas service layer existe
4. **Falta de confiança** - sem testes, refatorações são arriscadas
5. **Dependência externa incerta** - AI Lab pode estar down silenciosamente

---

## 2. Arquitetura da Solução

### Visão Geral

Abordagem em **cascata de dependências**: cada fase prepara terreno para a próxima.

```
Fase 1: TypeScript Fix
    ↓ (build passa)
Fase 2: Code Cleanup
    ↓ (código production-ready)
Fase 3: Bidding Reimplementation
    ↓ (feature completa)
Fase 4: Test Coverage
    ↓ (confiança em refactoring)
Fase 5: AI Lab Investigation
    ↓ (validação externa)
```

### Princípios de Design

- **Mínima intervenção**: Corrigir apenas o necessário, não refatorar
- **Preservar padrões**: Seguir convenções já estabelecidas no projeto
- **Isolamento**: Cada fase é independente, rollback fácil
- **Validação contínua**: `npm run typecheck` após cada mudança

---

## 3. Fase 1: Correção TypeScript

### Objetivo

Resolver 40+ erros de compilação causados por campos desatualizados do schema Prisma.

### Arquivos Afetados

| Arquivo | Erros | Causa |
|---------|-------|-------|
| `server/services/radar/competitor-intelligence-service.ts` | 5 | Campos snake_case (cnpj_fornecedor, data_publicacao, orgao, objeto, valor_estimado, modalidade) |
| `server/services/radar/recurrence-radar-service.ts` | 14 | Campos snake_case (data_fim, valor_estimado, orgao, cnpj_orgao, objeto, fornecedor, cnpj_fornecedor, modalidade, municipio) |
| `lib/document-parser.ts` | 9 | Union types sem type narrowing correto |
| `components/radar/radar-opportunities-panel.tsx` | 7 | Null checks faltando em statePortalCatalog |
| `app/api/radar/opportunities/route.ts` | 1 | Tipo RadarPersonalizationSummary \| null não atribuível a null |
| `tests/radar-card-presentation.test.ts` | 1 | Mock com campo cnpj: undefined |

### Mapeamento de Campos

Schema atual (`RadarOpportunityIndex`):

```typescript
// Campos antigos (snake_case) → Campos novos (camelCase)
data_fim                  → dataEncerramentoProposta: DateTime?
data_publicacao           → dataPublicacaoPncp: DateTime?
orgao                     → agency: String?
objeto                    → objetoCompra: String?
valor_estimado            → valorTotalEstimado: Int?  // ⚠️ cents, não reais
cnpj_orgao                → cnpj: String?
modalidade                → modalidadeNome: String?
municipio                 → city: String?

// Campos removidos (não existem mais)
cnpj_fornecedor           → ❌ removido
fornecedor                → ❌ removido
```

### Estratégia de Correção

#### competitor-intelligence-service.ts (linhas 95-113)

**Antes**:
```typescript
const contratos = await prisma.radarOpportunityIndex.findMany({
  where: {
    cnpj_fornecedor: cnpj,  // ❌ campo não existe
    data_publicacao: { gte: ... },  // ❌ nome errado
  },
  orderBy: { data_publicacao: 'desc' },  // ❌ nome errado
});

return contratos.map(c => ({
  orgao: c.orgao || 'Não informado',  // ❌ campo não existe
  objeto: c.objeto || 'Não informado',  // ❌ campo não existe
  valor: c.valor_estimado || 0,  // ❌ campo não existe
  modalidade: c.modalidade || undefined,  // ❌ campo não existe
}));
```

**Depois**:
```typescript
// ⚠️ cnpj_fornecedor foi removido - não há mais essa busca
// Alternativa: buscar por histórico de contratos vencidos (precisa de outra tabela)
// Por ora: retornar array vazio e logar warning
logger.warn('competitor-intelligence: cnpj_fornecedor field removed from schema');
return [];

// OU se tiver tabela de contratos separada:
// const contratos = await prisma.contract.findMany({ where: { supplierCnpj: cnpj } });
```

#### recurrence-radar-service.ts (linhas 117-148)

**Antes**:
```typescript
where: {
  data_fim: { gte: ..., lte: ... },  // ❌ nome errado
},
orderBy: { data_fim: 'asc' },  // ❌ nome errado

const isDentroJanela = opp.data_fim && ...;  // ❌ nome errado
const valorCents = opp.valor_estimado || 0;  // ❌ nome errado + já está em cents?
```

**Depois**:
```typescript
where: {
  dataEncerramentoProposta: { gte: ..., lte: ... },  // ✅
},
orderBy: { dataEncerramentoProposta: 'asc' },  // ✅

const isDentroJanela = opp.dataEncerramentoProposta && ...;  // ✅
const valorCents = opp.valorTotalEstimado || 0;  // ✅ já é cents no Prisma
```

#### document-parser.ts (linhas 78-222)

**Problema**: Union types `ParsedBlock & { type: "table" }` não permitem acesso a propriedades específicas.

**Solução**: Type guards antes de acessar propriedades:

```typescript
// Antes
if (block.type === 'table') {
  const headers = block.headers;  // ❌ Property 'headers' does not exist
}

// Depois
if (block.type === 'table' && 'headers' in block) {
  const headers = block.headers;  // ✅
}
```

#### radar-opportunities-panel.tsx (linhas 2595-2611)

**Problema**: Acesso direto a `statePortalCatalog` sem null check.

**Solução**:
```typescript
// Antes
const hasProducts = statePortalCatalog.products.length > 0;  // ❌ possibly null

// Depois
const hasProducts = statePortalCatalog?.products.length ?? 0 > 0;  // ✅
```

#### route.ts linha 1268

**Problema**: Tipo `RadarPersonalizationSummary | null` não atribuível a `null`.

**Solução**: Aceitar union type ou usar non-null assertion se garantido.

#### radar-card-presentation.test.ts linha 10

**Problema**: Mock com `cnpj: undefined` mas tipo espera `string | null`.

**Solução**:
```typescript
// Antes
cnpj: undefined,  // ❌

// Depois
cnpj: null,  // ✅
```

### Validação

- [ ] `npm run typecheck` retorna 0 erros
- [ ] Queries Prisma retornam dados esperados
- [ ] Nenhuma quebra em runtime (campos undefined)

### Riscos e Decisões

- **competitor-intelligence-service**: Campo `cnpj_fornecedor` foi confirmadamente removido do schema `RadarOpportunityIndex`. 
  - **Decisão**: Retornar array vazio e logar warning explicativo. 
  - **Justificativa**: Essa funcionalidade requer nova tabela ou relacionamento (ex: `Contract` com `supplierCnpj`). Fora do escopo desta correção.
  - **Ação futura**: Criar issue para reimplementar histórico de contratos por fornecedor.

---

## 4. Fase 2: Limpeza de Código

### Objetivo

Remover logs de debug e console temporários, deixar código production-ready.

### DEBUG Logs (7 ocorrências)

| Arquivo | Linha | Contexto |
|---------|-------|----------|
| `server/services/analysis-service.ts` | 2622 | "DEBUG: Log before creating snapshot" |
| `server/services/analysis-service.ts` | 2672 | "DEBUG: Log after snapshot upsert" |
| `server/services/analysis-service.ts` | 3072 | "DEBUG: Log professionalReport from AI Lab response" |
| `server/services/analysis-service.ts` | 3100 | "DEBUG: Log insight before returning" |
| `server/integrations/ai-lab/operations/pncp.ts` | 72 | "DEBUG: Log raw polling result" |
| `server/integrations/ai-lab/operations/pncp.ts` | 163 | "DEBUG: Log raw sync response" |
| `server/services/radar/radar-analysis-pipeline.ts` | 2188 | "DEBUG: Log detailed result structure" |

### console.* calls (17 ocorrências)

Distribuídos em `app/` e `server/`. Identificar com:

```bash
grep -rn "console\.\(log\|warn\|error\)" --include="*.ts" --include="*.tsx" app/ server/
```

### Estratégia

#### DEBUG comments

**Opção A**: Remover completamente (logs temporários de debug)
```typescript
// Antes
// DEBUG: Log before creating snapshot
console.log('Snapshot data:', data);

// Depois
// (removido)
```

**Opção B**: Converter para logger.debug() (se informação útil)
```typescript
// Antes
// DEBUG: Log raw polling result
console.log('Poll result:', result);

// Depois
logger.debug('AI Lab polling result', { result });
```

#### console.* calls

- `console.log` → `logger.info()` ou remover
- `console.warn` → `logger.warn()`
- `console.error` → `logger.error()`

Excepções:
- Scripts em `scripts/` podem manter console (não são production code)
- Testes podem manter console para debugging

### Validação

```bash
# Deve retornar 0 resultados
grep -r "DEBUG:" --include="*.ts" --include="*.tsx" server/ app/

# Deve retornar 0 resultados (exceto scripts/ e tests/)
grep -r "console\." --include="*.ts" --include="*.tsx" server/ app/ | grep -v scripts/ | grep -v tests/
```

---

## 5. Fase 3: Reimplementar Bidding

### Objetivo

Restaurar módulo de lance automático desabilitado em `app/opportunities/bidding/page.tsx`.

### Estado Atual

```tsx
// app/opportunities/bidding/page.tsx:21
// TODO: Recriar OpportunityBidAutomationStatus e OpportunityBiddingModule

function BidAutomationPlaceholder() { ... }
function BiddingModulePlaceholder() { ... }
```

### Componentes Faltando

#### 1. OpportunityBidAutomationStatus

**Responsabilidade**: Exibir status resumido da automação de lances.

**Props**:
```typescript
interface OpportunityBidAutomationStatusProps {
  summary: {
    activeOpportunities: number;
    pendingBids: number;
    completedBids: number;
    budget: { allocated: number; remaining: number };
  };
}
```

**Layout**: Card horizontal com 4 métricas + progress bar de budget.

**Dados**: Já existe `getUserBidAutomationSummary()` em `opportunity-bid-automation-service.ts`.

#### 2. OpportunityBiddingModule

**Responsabilidade**: Lista de oportunidades ativas com controles de lance.

**Props**:
```typescript
interface OpportunityBiddingModuleProps {
  opportunities: Array<{
    id: string;
    title: string;
    agency: string;
    currentBid: number;
    minBid: number;
    deadline: Date;
    autoLanceEnabled: boolean;
    strategy: 'AGGRESSIVE' | 'CONSERVATIVE' | 'BALANCED';
  }>;
}
```

**Layout**: 
- Tabela responsiva com colunas: Licitação, Órgão, Lance Atual, Prazo, Estratégia, Ações
- Ações: Toggle auto-lance, Ajustar estratégia, Ver detalhes

**Dados**: `listOpportunityAnalyses()` retorna análises, filtrar por `status = PARTICIPATING`.

### Arquitetura

```
app/opportunities/bidding/page.tsx (Server Component)
    ↓ async/await
getUserBidAutomationSummary(user.id)
listOpportunityAnalyses({ userId: user.id, status: 'PARTICIPATING' })
    ↓ pass as props
<OpportunityBidAutomationStatus summary={...} />  (Client Component)
<OpportunityBiddingModule opportunities={...} />  (Client Component)
```

### Implementação

#### Estrutura de Arquivos

```
components/opportunities/
├── bid-automation-status.tsx          (novo)
└── bidding-module.tsx                 (novo)
```

#### bid-automation-status.tsx

```tsx
"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { DollarSign, Clock, CheckCircle, AlertCircle } from "lucide-react";

interface BidAutomationStatusProps {
  summary: {
    activeOpportunities: number;
    pendingBids: number;
    completedBids: number;
    budget: { allocated: number; remaining: number };
  };
}

export function OpportunityBidAutomationStatus({ summary }: BidAutomationStatusProps) {
  const budgetUsedPercent = 
    ((summary.budget.allocated - summary.budget.remaining) / summary.budget.allocated) * 100;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Automação de Lances - Resumo</CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <MetricCard
          icon={<Clock />}
          label="Oportunidades Ativas"
          value={summary.activeOpportunities}
        />
        <MetricCard
          icon={<AlertCircle />}
          label="Lances Pendentes"
          value={summary.pendingBids}
        />
        <MetricCard
          icon={<CheckCircle />}
          label="Lances Completos"
          value={summary.completedBids}
        />
        <div>
          <div className="flex items-center gap-2 mb-2">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Budget</span>
          </div>
          <div className="text-2xl font-bold">
            R$ {(summary.budget.remaining / 100).toLocaleString('pt-BR')}
          </div>
          <Progress value={budgetUsedPercent} className="mt-2" />
          <p className="text-xs text-muted-foreground mt-1">
            {budgetUsedPercent.toFixed(0)}% utilizado
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function MetricCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <div className="text-muted-foreground">{icon}</div>
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>
      <div className="text-2xl font-bold">{value}</div>
    </div>
  );
}
```

#### bidding-module.tsx

```tsx
"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

interface Opportunity {
  id: string;
  title: string;
  agency: string;
  currentBid: number;
  minBid: number;
  deadline: Date;
  autoLanceEnabled: boolean;
  strategy: 'AGGRESSIVE' | 'CONSERVATIVE' | 'BALANCED';
}

interface BiddingModuleProps {
  opportunities: Opportunity[];
}

export function OpportunityBiddingModule({ opportunities }: BiddingModuleProps) {
  const [localOpps, setLocalOpps] = useState(opportunities);

  const toggleAutoLance = (oppId: string) => {
    setLocalOpps(prev =>
      prev.map(opp =>
        opp.id === oppId ? { ...opp, autoLanceEnabled: !opp.autoLanceEnabled } : opp
      )
    );
    // TODO: Chamar API para persistir mudança
  };

  if (opportunities.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground">
          Nenhuma oportunidade ativa para lance automático.
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Oportunidades com Lance Automático</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {localOpps.map(opp => (
            <div
              key={opp.id}
              className="flex items-center justify-between border-b pb-4 last:border-b-0"
            >
              <div className="flex-1">
                <h4 className="font-medium">{opp.title}</h4>
                <p className="text-sm text-muted-foreground">{opp.agency}</p>
                <div className="flex items-center gap-4 mt-2">
                  <span className="text-sm">
                    Lance: <strong>R$ {(opp.currentBid / 100).toLocaleString('pt-BR')}</strong>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    Encerra {formatDistanceToNow(new Date(opp.deadline), { addSuffix: true, locale: ptBR })}
                  </span>
                  <Badge variant={opp.strategy === 'AGGRESSIVE' ? 'destructive' : 'secondary'}>
                    {opp.strategy}
                  </Badge>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={opp.autoLanceEnabled}
                    onCheckedChange={() => toggleAutoLance(opp.id)}
                  />
                  <span className="text-sm">Auto-lance</span>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <a href={`/opportunities/${opp.id}`}>Detalhes</a>
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
```

#### Atualizar page.tsx

```tsx
// app/opportunities/bidding/page.tsx
import { OpportunityBidAutomationStatus } from "@/components/opportunities/bid-automation-status";
import { OpportunityBiddingModule } from "@/components/opportunities/bidding-module";

export default async function OpportunityBiddingPage() {
  const user = await requireCurrentUser();
  
  // Feature flag check (já existe)
  const bidRequirement = getToolSuiteFeatureRequirement(user.subscription.plan.key, "BID_AUTOMATION");
  if (!bidRequirement.allowed) {
    return <UpgradePrompt />;
  }

  // Fetch data
  const summary = await getUserBidAutomationSummary(user.id);
  const analyses = await listOpportunityAnalyses({
    userId: user.id,
    status: 'PARTICIPATING',
  });

  // Transform para formato esperado pelo componente
  // Nota: Dados vêm do modelo Analysis + OpportunityBidProfile relacionado
  const opportunities = analyses
    .filter(a => a.bidProfile)  // Apenas análises com perfil de lance
    .map(analysis => ({
      id: analysis.id,
      title: analysis.pncpVisibleTitle ?? analysis.caseName,
      agency: analysis.agency,
      currentBid: analysis.bidProfile!.initialBidCents ?? 0,
      minBid: analysis.bidProfile!.minBidCents ?? 0,
      deadline: analysis.pncpProposalEndAt ?? new Date(),
      autoLanceEnabled: analysis.bidProfile!.isEnabled,
      strategy: 'BALANCED' as const,  // TODO: adicionar campo strategy ao OpportunityBidProfile
    }));

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Ferramentas de pregão"
        title="Lance automático com guardrails"
        description="Automação de lances com estratégia e controle de risco."
      />
      
      <div className="space-y-6">
        <OpportunityBidAutomationStatus summary={summary} />
        <OpportunityBiddingModule opportunities={opportunities} />
      </div>
    </WorkspacePage>
  );
}
```

### Validação

- [ ] Componentes renderizam sem erros
- [ ] Feature flag bloqueia acesso em planos inferiores
- [ ] Dados mockados/reais aparecem corretamente
- [ ] Toggle auto-lance funciona (UI - persistência em TODO)
- [ ] Build passa com novos componentes

### Limitações Conhecidas

- **Persistência**: Toggle auto-lance atualiza `OpportunityBidProfile.isEnabled` mas requer endpoint API adicional (marcado como TODO no componente)
- **Real-time**: Não há websocket/polling para atualizar lances em tempo real
- **Histórico**: Não mostra histórico de lances anteriores
- **Estratégia**: Campo `strategy` não existe no schema atual - todos os perfis mostram "BALANCED" (adicionar campo ao OpportunityBidProfile em versão futura)

---

## 6. Fase 4: Cobertura de Testes

### Objetivo

Adicionar testes unitários para módulos críticos usando Vitest (já configurado).

### Escopo de Cobertura

#### Módulos Prioritários

1. **Scoring Engine** (`server/services/scoring/`)
   - Score 0-10 em diferentes cenários
   - Top 3 fatores de explicabilidade
   - Fallback determinístico

2. **Rules Engine** (`server/services/rules/`)
   - Badge urgente (48h antes do encerramento)
   - Auto-limpeza da agenda
   - Notificações críticas

3. **Radar Sync** (`server/services/radar/radar-ai-lab-sync.ts`)
   - Retry logic (3 tentativas)
   - Paginação
   - Error handling

4. **Formatação** (`lib/format.ts`)
   - Valores monetários (cents → reais)
   - Datas (formatDistanceToNow)
   - CNPJ/CPF

5. **Recurrence Radar** (`recurrence-radar-service.ts`)
   - Busca por janela de datas
   - Mapeamento correto de campos

**Nota**: `competitor-intelligence-service.ts` não será testado pois a funcionalidade está temporariamente desabilitada (retorna array vazio até nova implementação).

### Estrutura de Testes

```
tests/
├── unit/
│   ├── scoring/
│   │   ├── scoring-engine.test.ts
│   │   └── scoring-explainability.test.ts
│   ├── rules/
│   │   ├── urgent-badge.test.ts
│   │   └── auto-cleanup.test.ts
│   ├── radar/
│   │   ├── ai-lab-sync.test.ts
│   │   └── recurrence-radar.test.ts
│   └── lib/
│       └── format.test.ts
└── vitest.config.ts (já existe)
```

### Exemplos de Testes

#### tests/unit/scoring/scoring-engine.test.ts

```typescript
import { describe, it, expect, vi } from 'vitest';
import { calculateOpportunityScore } from '@/server/services/scoring';

describe('Scoring Engine', () => {
  it('deve retornar score 0 para oportunidade sem dados', async () => {
    const result = await calculateOpportunityScore({
      opportunityId: 'test-1',
      companyProfile: {},
      historicalData: null,
    });
    
    expect(result.score).toBe(0);
    expect(result.topFactors).toHaveLength(3);
  });

  it('deve retornar score 10 para match perfeito', async () => {
    const result = await calculateOpportunityScore({
      opportunityId: 'test-2',
      companyProfile: {
        cnae: '6202-3/00',
        successRate: 0.95,
      },
      historicalData: {
        winsInAgency: 10,
        totalBids: 10,
      },
    });
    
    expect(result.score).toBeGreaterThanOrEqual(8);
  });

  it('deve usar fallback determinístico quando ML indisponível', async () => {
    vi.mock('@/server/services/ml-client', () => ({
      predictScore: vi.fn().mockRejectedValue(new Error('ML service down')),
    }));

    const result = await calculateOpportunityScore({
      opportunityId: 'test-3',
      companyProfile: {},
    });
    
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(10);
    expect(result.usedFallback).toBe(true);
  });
});
```

#### tests/unit/rules/urgent-badge.test.ts

```typescript
import { describe, it, expect } from 'vitest';
import { shouldShowUrgentBadge } from '@/server/services/rules';
import { addHours } from 'date-fns';

describe('Rules Engine - Urgent Badge', () => {
  it('deve mostrar badge para oportunidade encerrando em 24h', () => {
    const deadline = addHours(new Date(), 24);
    expect(shouldShowUrgentBadge(deadline)).toBe(true);
  });

  it('não deve mostrar badge para oportunidade encerrando em 72h', () => {
    const deadline = addHours(new Date(), 72);
    expect(shouldShowUrgentBadge(deadline)).toBe(false);
  });

  it('deve mostrar badge para oportunidade já encerrada', () => {
    const deadline = addHours(new Date(), -1);
    expect(shouldShowUrgentBadge(deadline)).toBe(true);
  });
});
```

#### tests/unit/radar/ai-lab-sync.test.ts

```typescript
import { describe, it, expect, vi } from 'vitest';
import { syncOpportunitiesFromAiLab } from '@/server/services/radar/radar-ai-lab-sync';
import * as aiLabClient from '@/server/integrations/ai-lab';

describe('Radar AI Lab Sync', () => {
  it('deve fazer retry em caso de falha', async () => {
    const mockSearch = vi.spyOn(aiLabClient, 'searchRadarOpportunities')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ items: [], total: 0 });

    await syncOpportunitiesFromAiLab({ limit: 10 });

    expect(mockSearch).toHaveBeenCalledTimes(3);
  });

  it('deve paginar corretamente', async () => {
    const mockSearch = vi.spyOn(aiLabClient, 'searchRadarOpportunities')
      .mockResolvedValueOnce({ items: new Array(100).fill({}), total: 250 })
      .mockResolvedValueOnce({ items: new Array(100).fill({}), total: 250 })
      .mockResolvedValueOnce({ items: new Array(50).fill({}), total: 250 });

    const result = await syncOpportunitiesFromAiLab({ 
      limit: 100, 
      maxPages: 3 
    });

    expect(result.fetched).toBe(250);
    expect(mockSearch).toHaveBeenCalledTimes(3);
  });
});
```

### Mocks e Fixtures

#### Prisma Mock

```typescript
// tests/setup.ts
import { vi } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { mockDeep, mockReset } from 'vitest-mock-extended';

export const prismaMock = mockDeep<PrismaClient>();

vi.mock('@/server/db', () => ({
  prisma: prismaMock,
}));

beforeEach(() => {
  mockReset(prismaMock);
});
```

#### Redis Mock

```typescript
// tests/mocks/redis.ts
export const redisMock = {
  get: vi.fn().mockResolvedValue(null),
  set: vi.fn().mockResolvedValue('OK'),
  del: vi.fn().mockResolvedValue(1),
};
```

### Validação

```bash
npm test
```

**Critério de sucesso**: 
- [ ] Todas as suites passam
- [ ] Cobertura mínima: 70% nos módulos testados
- [ ] 0 testes flakey (rodar 10x sem falhas)

### Limitações

- **Não são testes E2E**: Não testam UI nem fluxos completos
- **Mocks podem divergir**: Precisam ser mantidos atualizados com schemas reais
- **Sem cobertura completa**: Apenas módulos críticos, não todo o sistema

---

## 7. Fase 5: Investigação AI Lab

### Objetivo

Validar conectividade e schema da API externa do AI Lab, documentar status atual.

### Contexto (da memória)

```
AI Lab em junho/2026 apresentando 3 problemas:
1. GET /api/v1/radar/opportunities → HTTP 200 com HTML (SPA fallback)
2. GET /api/v1/radar/search → HTTP 500 (schema Prisma quebrado)
3. GET /api/v1/radar/contracts → HTTP 500 (tabela não existe)
4. GET /api/health → HTTP 200 OK (engana - serviços respondem mas schema quebrado)
```

### Checklist de Validação

#### 1. Conectividade

```bash
# Health check
curl -i https://ai-lab-553364876432.southamerica-east1.run.app/api/health

# Radar opportunities (real test)
curl -i https://ai-lab-553364876432.southamerica-east1.run.app/api/v1/radar/opportunities?pageSize=1
```

**Esperado**: JSON válido, não HTML da SPA.

#### 2. Schema Validation

Se API responder JSON, validar campos:

```typescript
interface RadarOpportunityResponse {
  items: Array<{
    id: string;
    source: string;  // ⚠️ Memória indica "column 'source' does not exist"
    // ... outros campos
  }>;
  total: number;
}
```

#### 3. Logs do LicitaCheck

Verificar se `syncOpportunitiesFromAiLab` está falhando silenciosamente:

```bash
# No Cloud Run do LicitaCheck
gcloud logging read "resource.type=cloud_run_revision AND textPayload=~'AI Lab sync'" --limit 50
```

#### 4. Tabela RadarOpportunityIndex

Verificar se está vazia:

```sql
SELECT COUNT(*) FROM "RadarOpportunityIndex";
SELECT * FROM "RadarOpportunityIndex" LIMIT 5;
```

### Cenários Possíveis

| Cenário | Diagnóstico | Ação |
|---------|-------------|------|
| API retorna HTML | SPA fallback mal configurado no AI Lab | Deploy fix no AI Lab (fora de escopo) |
| API retorna 500 com erro Prisma | Migration não aplicada no AI Lab | Rodar `prisma migrate deploy` no AI Lab |
| API retorna JSON mas campos ausentes | Schema divergente entre LicitaCheck e AI Lab | Atualizar client do LicitaCheck |
| API offline (timeout/connection refused) | AI Lab down | Escalar para infra |

### Entregável

Documento markdown: `docs/ai-lab-investigation-2026-06-26.md`

**Conteúdo**:
- Status atual da API (online/offline)
- Endpoints testados + respostas
- Erros encontrados (se houver)
- Impacto no LicitaCheck
- Recomendações de ação

### Limitações

- **Sem side effects**: Não fazer deploy nem migrations no AI Lab
- **Read-only**: Apenas diagnóstico, não correção
- **Escopo externo**: AI Lab pode estar sob controle de outro time/projeto

---

## 8. Plano de Rollback

### Fase 1: TypeScript

**Se quebrar em runtime**:
1. Git revert do commit
2. Investigar query Prisma com `prisma studio`
3. Verificar se migration foi aplicada corretamente

### Fase 2: Logs

**Se perder informação importante**:
1. Logs estão no git history
2. Restaurar linhas específicas com `git show`

### Fase 3: Bidding

**Se componente não renderizar**:
1. Reverter para placeholders originais
2. Investigar erro no console do browser
3. Validar props passadas pelo server component

### Fase 4: Testes

**Se testes falharem**:
- Testes não afetam produção
- Ajustar até passar ou desabilitar suite específica

### Fase 5: AI Lab

- Apenas leitura, sem rollback necessário

---

## 9. Métricas de Sucesso

| Fase | Métrica | Alvo |
|------|---------|------|
| 1 | Erros TypeScript | 0 |
| 2 | DEBUG logs | 0 |
| 2 | console.* calls | 0 (exceto scripts/tests) |
| 3 | Módulo Bidding funcional | ✅ |
| 4 | Cobertura de testes | ≥70% nos módulos testados |
| 5 | Documento AI Lab | Completo com recomendações |

**Validação final**:
```bash
npm run validate  # typecheck + lint + test + build
```

Deve passar sem erros.

---

## 10. Cronograma Estimado

| Fase | Esforço | Dependências |
|------|---------|--------------|
| 1. TypeScript | 2-3 horas | Nenhuma |
| 2. Logs | 1 hora | Fase 1 |
| 3. Bidding | 3-4 horas | Fase 2 |
| 4. Testes | 4-5 horas | Fases 1-3 |
| 5. AI Lab | 1 hora | Nenhuma (paralela) |

**Total**: 11-14 horas de desenvolvimento

**Nota**: Fases 1-3 são sequenciais, Fase 4 e 5 podem rodar após Fase 3.

---

## 11. Riscos e Mitigações

| Risco | Probabilidade | Impacto | Mitigação |
|-------|---------------|---------|-----------|
| Campos Prisma mapeados incorretamente | Média | Alto | Validar com `prisma studio` antes de commitar |
| competitor-intelligence quebrar completamente | Alta | Médio | Retornar array vazio + logar warning, investigar depois |
| Bidding service retornar dados inesperados | Baixa | Médio | Mostrar empty state em caso de erro |
| Testes flakey | Média | Baixo | Rodar 10x antes de considerar estável |
| AI Lab offline | Alta | Baixo | Apenas documentar, não bloqueia outras fases |

---

## 12. Próximos Passos Após Implementação

1. **Monitoramento**: Adicionar metrics para tracking de errors (Sentry/Datadog)
2. **Documentação**: Atualizar CLAUDE.md com novos componentes
3. **Backlog**:
   - Persistência do toggle auto-lance (TODO na Fase 3)
   - Histórico de lances no módulo Bidding
   - Testes E2E com Playwright
   - Cobertura completa de testes (além dos módulos críticos)
   - Resolver definitivamente problema do AI Lab

---

## Aprovação

- [ ] Design revisado e aprovado pelo usuário
- [ ] Spec escrita e commitada
- [ ] Pronto para planning (invocar writing-plans skill)
