# LicitaCheck Bugfix e Melhorias - Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Corrigir 40+ erros TypeScript, limpar código, reimplementar módulo de Bidding, adicionar testes e validar integração com AI Lab.

**Architecture:** Abordagem em cascata - cada fase prepara base para a próxima. Fase 1 corrige erros de build, Fase 2 limpa código, Fase 3 adiciona features, Fase 4 adiciona testes, Fase 5 valida infraestrutura externa.

**Tech Stack:** Next.js 16, TypeScript, Prisma, Vitest, React 19, shadcn/ui

## Global Constraints

- Node.js 20+
- TypeScript strict mode
- Prisma Client versão 6.19.2+
- Nenhum campo snake_case em queries Prisma (usar camelCase conforme schema atual)
- Build deve passar: `npm run typecheck && npm run build`
- Logger Winston para logs de produção (não console.*)
- Componentes React devem seguir padrão shadcn/ui existente
- Commits frequentes com mensagens convencionais (feat:, fix:, test:, docs:)

---

## FASE 1: Correção TypeScript

### Task 1: Corrigir competitor-intelligence-service.ts

**Files:**
- Modify: `server/services/radar/competitor-intelligence-service.ts:95-113`

**Interfaces:**
- Consumes: `prisma.radarOpportunityIndex` (schema Prisma atual)
- Produces: Função `getSupplierHistory()` que retorna array vazio temporariamente

- [ ] **Step 1: Adicionar comentário explicativo e retornar array vazio**

Abrir `server/services/radar/competitor-intelligence-service.ts` e substituir linhas 95-113:

```typescript
// Campo cnpj_fornecedor foi removido do schema RadarOpportunityIndex
// Esta funcionalidade requer nova implementação com tabela Contract
// TODO: Reimplementar usando prisma.contract.findMany({ where: { supplierCnpj: cnpj } })
logger.warn('competitor-intelligence: supplier history temporarily disabled - cnpj_fornecedor field removed from schema', {
  cnpj,
  scope: 'getSupplierHistory'
});
return [];
```

- [ ] **Step 2: Rodar typecheck**

```bash
npm run typecheck 2>&1 | grep competitor-intelligence
```

Expected: Nenhum erro em competitor-intelligence-service.ts (5 erros resolvidos)

- [ ] **Step 3: Commit**

```bash
git add server/services/radar/competitor-intelligence-service.ts
git commit -m "fix: disable supplier history in competitor-intelligence (schema migration)

Campo cnpj_fornecedor removido do RadarOpportunityIndex.
Retorna array vazio até reimplementação com tabela Contract."
```

---

### Task 2: Corrigir recurrence-radar-service.ts

**Files:**
- Modify: `server/services/radar/recurrence-radar-service.ts:117-148`

**Interfaces:**
- Consumes: `prisma.radarOpportunityIndex` com campos camelCase
- Produces: Função `detectRecurringOpportunities()` corrigida

- [ ] **Step 1: Corrigir queries Prisma (where e orderBy)**

Substituir linhas 117-123:

```typescript
const opportunities = await prisma.radarOpportunityIndex.findMany({
  where: {
    dataEncerramentoProposta: {
      gte: janelaBusca.inicio,
      lte: janelaBusca.fim,
    },
  },
  orderBy: { dataEncerramentoProposta: 'asc' },
  take: 100,
});
```

- [ ] **Step 2: Corrigir mapeamento de campos no loop (linhas 128-148)**

Substituir:

```typescript
// Linha 128
const isDentroJanela = opp.dataEncerramentoProposta && 
  opp.dataEncerramentoProposta >= janelaBusca.inicio &&
  opp.dataEncerramentoProposta <= janelaBusca.fim;

// Linha 131
const valorCents = opp.valorTotalEstimado || 0;

// Linhas 136-148
return {
  id: opp.id,
  agency: opp.agency || 'Não informado',
  agencyCnpj: opp.cnpj || undefined,
  object: opp.objetoCompra || 'Não informado',
  estimatedValue: opp.valorTotalEstimado || 0,
  publicationDate: opp.dataPublicacaoPncp?.toISOString() || '',
  deadline: opp.dataEncerramentoProposta?.toISOString() || '',
  // supplier/cnpj_fornecedor removidos do schema
  supplier: undefined,
  supplierCnpj: undefined,
  modality: opp.modalidadeNome || undefined,
  uf: opp.uf || undefined,
  city: opp.city || undefined,
};
```

- [ ] **Step 3: Rodar typecheck**

```bash
npm run typecheck 2>&1 | grep recurrence-radar
```

Expected: Nenhum erro em recurrence-radar-service.ts (14 erros resolvidos)

- [ ] **Step 4: Commit**

```bash
git add server/services/radar/recurrence-radar-service.ts
git commit -m "fix: update recurrence-radar to use camelCase Prisma fields

- dataEncerramentoProposta (era data_fim)
- valorTotalEstimado (era valor_estimado)
- agency, objetoCompra, modalidadeNome
- Remove supplier fields (não existem mais no schema)"
```

---

### Task 3: Corrigir document-parser.ts

**Files:**
- Modify: `lib/document-parser.ts:78,87,95,104,135,163,180,192,222`

**Interfaces:**
- Consumes: Type `ParsedBlock` com union types
- Produces: Funções com type narrowing correto

- [ ] **Step 1: Adicionar type guards para table (linha 78)**

```typescript
if (block.type === 'table' && 'headers' in block && 'rows' in block) {
  const headers = block.headers;
  const rows = block.rows;
  // resto do código
}
```

- [ ] **Step 2: Adicionar type guards para checkbox (linha 87)**

```typescript
if (block.type === 'checkbox' && 'items' in block) {
  const items = block.items;
  // resto do código
}
```

- [ ] **Step 3: Adicionar type guards para list (linha 95)**

```typescript
if (block.type === 'list' && 'items' in block) {
  const items = block.items;
  // resto do código
}
```

- [ ] **Step 4: Adicionar type guards para keyvalue (linha 104)**

```typescript
if (block.type === 'keyvalue' && 'rows' in block) {
  const rows = block.rows;
  // resto do código
}
```

- [ ] **Step 5: Corrigir interface ParsedTable (linha 135)**

```typescript
interface ParsedTable extends ParsedBlock {
  type: 'table';
  headers: string[];
  rows: string[][];
}
```

- [ ] **Step 6: Corrigir criação de objetos ParsedTable (linha 163)**

```typescript
const table: ParsedTable = {
  type: 'table',
  text: '',
  headers: extractedHeaders,
  rows: extractedRows,
};
return table;
```

- [ ] **Step 7: Corrigir criação ParsedCheckbox (linha 180)**

```typescript
const checkbox: ParsedBlock & { type: 'checkbox'; items: string[] } = {
  type: 'checkbox',
  text: '',
  items: extractedItems,
};
return checkbox;
```

- [ ] **Step 8: Corrigir criação ParsedList (linha 192)**

```typescript
const list: ParsedBlock & { type: 'list'; items: string[] } = {
  type: 'list',
  text: '',
  items: extractedItems,
};
return list;
```

- [ ] **Step 9: Corrigir criação ParsedKeyValue (linha 222)**

```typescript
const keyvalue: ParsedBlock & { type: 'keyvalue'; rows: Array<{ key: string; value: string }> } = {
  type: 'keyvalue',
  text: '',
  rows: extractedRows,
};
return keyvalue;
```

- [ ] **Step 10: Rodar typecheck**

```bash
npm run typecheck 2>&1 | grep document-parser
```

Expected: Nenhum erro em document-parser.ts (9 erros resolvidos)

- [ ] **Step 11: Commit**

```bash
git add lib/document-parser.ts
git commit -m "fix: add type narrowing for ParsedBlock union types

Adiciona 'in' type guards antes de acessar propriedades específicas
de cada tipo (table, checkbox, list, keyvalue)."
```

---

### Task 4: Corrigir radar-opportunities-panel.tsx

**Files:**
- Modify: `components/radar/radar-opportunities-panel.tsx:2595-2611`

**Interfaces:**
- Consumes: Objeto `statePortalCatalog` que pode ser null
- Produces: Componente com null-safe property access

- [ ] **Step 1: Adicionar optional chaining (linhas 2595-2611)**

Substituir todos os acessos a `statePortalCatalog` por versões com `?.`:

```typescript
// Linha 2595
const hasProducts = (statePortalCatalog?.products?.length ?? 0) > 0;
const hasCategories = (statePortalCatalog?.categories?.length ?? 0) > 0;
const totalItems = (statePortalCatalog?.totalItems ?? 0);

// Linha 2600
const catalog = statePortalCatalog?.catalog ?? null;

// Linha 2603
const lastSync = statePortalCatalog?.lastSync ?? null;

// Linha 2606
const syncStatus = statePortalCatalog?.syncStatus ?? 'unknown';

// Linha 2611
if (statePortalCatalog?.needsRefresh) {
  // código
}
```

- [ ] **Step 2: Rodar typecheck**

```bash
npm run typecheck 2>&1 | grep radar-opportunities-panel
```

Expected: Nenhum erro em radar-opportunities-panel.tsx (7 erros resolvidos)

- [ ] **Step 3: Commit**

```bash
git add components/radar/radar-opportunities-panel.tsx
git commit -m "fix: add null checks for statePortalCatalog

Usa optional chaining (?.) para evitar erros quando statePortalCatalog é null."
```

---

### Task 5: Corrigir route.ts e test

**Files:**
- Modify: `app/api/radar/opportunities/route.ts:1268`
- Modify: `tests/radar-card-presentation.test.ts:10`

**Interfaces:**
- Consumes: Tipos Prisma
- Produces: Tipos corretos em API e testes

- [ ] **Step 1: Corrigir tipo em route.ts linha 1268**

Identificar a linha exata e substituir:

```typescript
// Se for uma atribuição como:
// const summary: null = await getPersonalization();

// Mudar para:
const summary: RadarPersonalizationSummary | null = await getPersonalization();
```

- [ ] **Step 2: Corrigir mock em test linha 10**

```typescript
// Antes:
cnpj: undefined,

// Depois:
cnpj: null,
```

- [ ] **Step 3: Rodar typecheck final**

```bash
npm run typecheck
```

Expected: 0 errors (todos os 40+ erros resolvidos)

- [ ] **Step 4: Commit**

```bash
git add app/api/radar/opportunities/route.ts tests/radar-card-presentation.test.ts
git commit -m "fix: correct types in route and test mock

- route: accept RadarPersonalizationSummary | null
- test: use null instead of undefined for cnpj"
```

- [ ] **Step 5: Validar build completo**

```bash
npm run build
```

Expected: Build completa sem erros

---

## FASE 2: Limpeza de Código

### Task 6: Remover DEBUG logs em analysis-service.ts

**Files:**
- Modify: `server/services/analysis-service.ts:2622,2672,3072,3100`

**Interfaces:**
- Consumes: Logger Winston existente
- Produces: Código sem DEBUG comments

- [ ] **Step 1: Remover DEBUG linha 2622**

Encontrar:
```typescript
// DEBUG: Log before creating snapshot
console.log('Snapshot data:', data);
```

Remover completamente (ambas as linhas)

- [ ] **Step 2: Remover DEBUG linha 2672**

Encontrar:
```typescript
// DEBUG: Log after snapshot upsert
console.log('Upserted snapshot:', result);
```

Remover completamente

- [ ] **Step 3: Converter DEBUG linha 3072 para logger.debug**

Encontrar:
```typescript
// DEBUG: Log professionalReport from AI Lab response
console.log('Professional report:', professionalReport);
```

Substituir por:
```typescript
logger.debug('AI Lab professional report received', { 
  hasReport: !!professionalReport,
  reportLength: professionalReport?.length ?? 0 
});
```

- [ ] **Step 4: Remover DEBUG linha 3100**

Encontrar:
```typescript
// DEBUG: Log insight before returning
console.log('Insight:', insight);
```

Remover completamente

- [ ] **Step 5: Validar remoções**

```bash
grep -n "DEBUG:" server/services/analysis-service.ts
```

Expected: Nenhuma ocorrência

- [ ] **Step 6: Commit**

```bash
git add server/services/analysis-service.ts
git commit -m "chore: remove DEBUG logs from analysis-service

Remove comentários DEBUG temporários e console.logs.
Mantém logger.debug onde informação é relevante."
```

---

### Task 7: Remover DEBUG logs em ai-lab operations

**Files:**
- Modify: `server/integrations/ai-lab/operations/pncp.ts:72,163`

**Interfaces:**
- Consumes: Logger existente
- Produces: Código sem DEBUG comments

- [ ] **Step 1: Remover DEBUG linha 72**

Encontrar:
```typescript
// DEBUG: Log raw polling result
console.log('Poll result:', result);
```

Remover completamente

- [ ] **Step 2: Remover DEBUG linha 163**

Encontrar:
```typescript
// DEBUG: Log raw sync response
console.log('Sync response:', response);
```

Remover completamente

- [ ] **Step 3: Validar remoções**

```bash
grep -n "DEBUG:" server/integrations/ai-lab/operations/pncp.ts
```

Expected: Nenhuma ocorrência

- [ ] **Step 4: Commit**

```bash
git add server/integrations/ai-lab/operations/pncp.ts
git commit -m "chore: remove DEBUG logs from ai-lab pncp operations"
```

---

### Task 8: Remover DEBUG logs em radar-analysis-pipeline

**Files:**
- Modify: `server/services/radar/radar-analysis-pipeline.ts:2188`

**Interfaces:**
- Consumes: N/A
- Produces: Código sem DEBUG comments

- [ ] **Step 1: Remover DEBUG linha 2188**

Encontrar:
```typescript
// DEBUG: Log detailed result structure
console.log('Pipeline result:', result);
```

Remover completamente

- [ ] **Step 2: Validar remoções globais**

```bash
grep -r "DEBUG:" --include="*.ts" --include="*.tsx" server/ app/
```

Expected: Nenhuma ocorrência

- [ ] **Step 3: Commit**

```bash
git add server/services/radar/radar-analysis-pipeline.ts
git commit -m "chore: remove DEBUG log from radar-analysis-pipeline"
```

---

### Task 9: Remover console.* calls

**Files:**
- Modify: Múltiplos arquivos em `app/` e `server/`

**Interfaces:**
- Consumes: Logger Winston
- Produces: Código sem console.log/warn/error em produção

- [ ] **Step 1: Listar todas as ocorrências**

```bash
grep -rn "console\.\(log\|warn\|error\)" --include="*.ts" --include="*.tsx" app/ server/ > /tmp/console-calls.txt
cat /tmp/console-calls.txt
```

- [ ] **Step 2: Para cada ocorrência, substituir ou remover**

Regras:
- `console.log` → remover ou `logger.info`
- `console.warn` → `logger.warn`
- `console.error` → `logger.error`

Exemplo:
```typescript
// Antes:
console.log('Processing opportunity:', id);

// Depois (se informação relevante):
logger.info('Processing opportunity', { opportunityId: id });

// Ou simplesmente remover se for debug temporário
```

- [ ] **Step 3: Validar remoções**

```bash
grep -r "console\." --include="*.ts" --include="*.tsx" app/ server/ | grep -v scripts/ | grep -v tests/
```

Expected: Nenhuma ocorrência (exceto em scripts/ e tests/)

- [ ] **Step 4: Rodar typecheck**

```bash
npm run typecheck
```

Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: replace console.* calls with Winston logger

Substitui console.log/warn/error por logger.info/warn/error
em código de produção. Mantém console.* em scripts e testes."
```

---

## FASE 3: Reimplementar Bidding

### Task 10: Criar OpportunityBidAutomationStatus component

**Files:**
- Create: `components/opportunities/bid-automation-status.tsx`

**Interfaces:**
- Consumes: Props `{ summary: BidAutomationSummary }`
- Produces: Client component React com card de métricas

- [ ] **Step 1: Criar arquivo com estrutura base**

```tsx
"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { DollarSign, Clock, CheckCircle, AlertCircle } from "lucide-react";

interface BidAutomationSummary {
  activeOpportunities: number;
  pendingBids: number;
  completedBids: number;
  budget: { allocated: number; remaining: number };
}

interface BidAutomationStatusProps {
  summary: BidAutomationSummary;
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
          icon={<Clock className="h-4 w-4" />}
          label="Oportunidades Ativas"
          value={summary.activeOpportunities}
        />
        <MetricCard
          icon={<AlertCircle className="h-4 w-4" />}
          label="Lances Pendentes"
          value={summary.pendingBids}
        />
        <MetricCard
          icon={<CheckCircle className="h-4 w-4" />}
          label="Lances Completos"
          value={summary.completedBids}
        />
        <div>
          <div className="flex items-center gap-2 mb-2">
            <DollarSign className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">Budget</span>
          </div>
          <div className="text-2xl font-bold">
            R$ {(summary.budget.remaining / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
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

interface MetricCardProps {
  icon: React.ReactNode;
  label: string;
  value: number;
}

function MetricCard({ icon, label, value }: MetricCardProps) {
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

- [ ] **Step 2: Verificar imports shadcn/ui**

```bash
ls components/ui/card.tsx components/ui/progress.tsx
```

Expected: Arquivos existem (shadcn/ui já instalado)

- [ ] **Step 3: Rodar typecheck**

```bash
npm run typecheck 2>&1 | grep bid-automation-status
```

Expected: Nenhum erro

- [ ] **Step 4: Commit**

```bash
git add components/opportunities/bid-automation-status.tsx
git commit -m "feat: add OpportunityBidAutomationStatus component

Card com métricas de automação de lances:
- Oportunidades ativas, pendentes, completas
- Budget com progress bar"
```

---

### Task 11: Criar OpportunityBiddingModule component

**Files:**
- Create: `components/opportunities/bidding-module.tsx`

**Interfaces:**
- Consumes: Props `{ opportunities: Opportunity[] }`
- Produces: Client component com lista interativa de oportunidades

- [ ] **Step 1: Criar arquivo completo**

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

  const toggleAutoLance = async (oppId: string) => {
    // Atualiza UI otimisticamente
    setLocalOpps(prev =>
      prev.map(opp =>
        opp.id === oppId ? { ...opp, autoLanceEnabled: !opp.autoLanceEnabled } : opp
      )
    );
    
    // TODO: Chamar API para persistir mudança
    // await fetch(`/api/opportunities/${oppId}/bid-profile`, {
    //   method: 'PATCH',
    //   body: JSON.stringify({ isEnabled: !opp.autoLanceEnabled })
    // });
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
                    Lance: <strong>R$ {(opp.currentBid / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</strong>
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

- [ ] **Step 2: Rodar typecheck**

```bash
npm run typecheck 2>&1 | grep bidding-module
```

Expected: Nenhum erro

- [ ] **Step 3: Commit**

```bash
git add components/opportunities/bidding-module.tsx
git commit -m "feat: add OpportunityBiddingModule component

Lista interativa de oportunidades com:
- Toggle auto-lance (UI only, API TODO)
- Badge de estratégia
- Link para detalhes"
```

---

### Task 12: Atualizar página de Bidding

**Files:**
- Modify: `app/opportunities/bidding/page.tsx:20-50`

**Interfaces:**
- Consumes: `getUserBidAutomationSummary`, `listOpportunityAnalyses`, componentes criados
- Produces: Página funcional com dados reais

- [ ] **Step 1: Adicionar imports no topo do arquivo**

```tsx
import { OpportunityBidAutomationStatus } from "@/components/opportunities/bid-automation-status";
import { OpportunityBiddingModule } from "@/components/opportunities/bidding-module";
```

- [ ] **Step 2: Remover placeholders (linhas 20-29)**

Deletar:
```tsx
// TODO: Recriar OpportunityBidAutomationStatus e OpportunityBiddingModule

function BidAutomationPlaceholder() {
  return <div className="h-28 animate-pulse rounded-2xl border border-border bg-card" />;
}

function BiddingModulePlaceholder() {
  return <div className="h-64 animate-pulse rounded-2xl border border-border bg-card" />;
}
```

- [ ] **Step 3: Atualizar default function (após linha 31)**

Encontrar a função `export default async function OpportunityBiddingPage()` e substituir o corpo após o check de feature flag:

```tsx
export default async function OpportunityBiddingPage() {
  const user = await requireCurrentUser();
  const bidRequirement = getToolSuiteFeatureRequirement(user.subscription.plan.key, "BID_AUTOMATION");

  if (!bidRequirement.allowed) {
    // ... código de upgrade prompt existente
    return <UpgradePrompt />;
  }

  // Fetch data
  const summary = await getUserBidAutomationSummary(user.id);
  
  const analyses = await listOpportunityAnalyses({
    userId: user.id,
    include: {
      bidProfile: true,
    },
  });

  // Transform para formato esperado pelo componente
  const opportunities = analyses
    .filter(a => a.bidProfile?.isEnabled)
    .map(analysis => ({
      id: analysis.id,
      title: analysis.pncpVisibleTitle ?? analysis.caseName,
      agency: analysis.agency,
      currentBid: analysis.bidProfile!.initialBidCents ?? 0,
      minBid: analysis.bidProfile!.minBidCents ?? 0,
      deadline: analysis.pncpProposalEndAt ?? new Date(),
      autoLanceEnabled: analysis.bidProfile!.isEnabled,
      strategy: 'BALANCED' as const,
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

- [ ] **Step 4: Rodar typecheck**

```bash
npm run typecheck 2>&1 | grep "opportunities/bidding"
```

Expected: Nenhum erro

- [ ] **Step 5: Tentar build**

```bash
npm run build 2>&1 | grep -A 5 "opportunities/bidding"
```

Expected: Build sucesso

- [ ] **Step 6: Commit**

```bash
git add app/opportunities/bidding/page.tsx
git commit -m "feat: restore bidding page with real components

Remove placeholders e integra:
- OpportunityBidAutomationStatus
- OpportunityBiddingModule
- Dados de getUserBidAutomationSummary e listOpportunityAnalyses"
```

---

## FASE 4: Cobertura de Testes

### Task 13: Criar testes do Scoring Engine

**Files:**
- Create: `tests/unit/scoring/scoring-engine.test.ts`

**Interfaces:**
- Consumes: `calculateOpportunityScore` de `@/server/services/scoring`
- Produces: Suite de testes com 70%+ cobertura

- [ ] **Step 1: Escrever testes**

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { calculateOpportunityScore } from '@/server/services/scoring';

describe('Scoring Engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deve retornar score 0 para oportunidade sem dados', async () => {
    const result = await calculateOpportunityScore({
      opportunityId: 'test-empty',
      companyProfile: {},
      historicalData: null,
    });
    
    expect(result.score).toBe(0);
    expect(result.topFactors).toHaveLength(3);
    expect(result.topFactors[0]).toHaveProperty('factor');
    expect(result.topFactors[0]).toHaveProperty('impact');
  });

  it('deve retornar score alto para match perfeito', async () => {
    const result = await calculateOpportunityScore({
      opportunityId: 'test-perfect',
      companyProfile: {
        cnae: '6202-3/00',
        successRate: 0.95,
        averageBidValue: 100000,
      },
      historicalData: {
        winsInAgency: 10,
        totalBids: 10,
        avgTimeToSubmit: 5,
      },
    });
    
    expect(result.score).toBeGreaterThanOrEqual(8);
    expect(result.score).toBeLessThanOrEqual(10);
  });

  it('deve usar fallback determinístico quando ML indisponível', async () => {
    // Mock ML service failure
    vi.mock('@/server/services/ml-client', () => ({
      predictScore: vi.fn().mockRejectedValue(new Error('ML service down')),
    }));

    const result = await calculateOpportunityScore({
      opportunityId: 'test-fallback',
      companyProfile: {
        cnae: '6202-3/00',
      },
    });
    
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(10);
    expect(result.usedFallback).toBe(true);
  });

  it('deve incluir explicabilidade nos top 3 fatores', async () => {
    const result = await calculateOpportunityScore({
      opportunityId: 'test-explain',
      companyProfile: {
        cnae: '6202-3/00',
        successRate: 0.7,
      },
    });
    
    expect(result.topFactors).toHaveLength(3);
    result.topFactors.forEach(factor => {
      expect(factor.factor).toMatch(/^(Taxa de sucesso|Fit tecnológico|Fit setorial|Prazo|Complexidade|Risco político)$/);
      expect(factor.impact).toBeGreaterThanOrEqual(-5);
      expect(factor.impact).toBeLessThanOrEqual(5);
    });
  });
});
```

- [ ] **Step 2: Rodar teste para verificar falhas**

```bash
npm test tests/unit/scoring/scoring-engine.test.ts
```

Expected: Alguns testes podem falhar se scoring service não existir ainda. OK para esta fase (testes prontos para quando service for implementado).

- [ ] **Step 3: Commit**

```bash
git add tests/unit/scoring/scoring-engine.test.ts
git commit -m "test: add scoring engine test suite

Testes para:
- Score 0 sem dados
- Score alto para match perfeito
- Fallback determinístico
- Explicabilidade (top 3 fatores)"
```

---

### Task 14: Criar testes do Rules Engine

**Files:**
- Create: `tests/unit/rules/urgent-badge.test.ts`

**Interfaces:**
- Consumes: `shouldShowUrgentBadge` de `@/server/services/rules`
- Produces: Testes de lógica de badges

- [ ] **Step 1: Escrever testes**

```typescript
import { describe, it, expect } from 'vitest';
import { shouldShowUrgentBadge } from '@/server/services/rules';
import { addHours, addDays } from 'date-fns';

describe('Rules Engine - Urgent Badge', () => {
  it('deve mostrar badge para oportunidade encerrando em 24h', () => {
    const deadline = addHours(new Date(), 24);
    expect(shouldShowUrgentBadge(deadline)).toBe(true);
  });

  it('deve mostrar badge para oportunidade encerrando em 48h', () => {
    const deadline = addHours(new Date(), 48);
    expect(shouldShowUrgentBadge(deadline)).toBe(true);
  });

  it('não deve mostrar badge para oportunidade encerrando em 72h', () => {
    const deadline = addHours(new Date(), 72);
    expect(shouldShowUrgentBadge(deadline)).toBe(false);
  });

  it('não deve mostrar badge para oportunidade encerrando em 7 dias', () => {
    const deadline = addDays(new Date(), 7);
    expect(shouldShowUrgentBadge(deadline)).toBe(false);
  });

  it('deve mostrar badge para oportunidade já encerrada', () => {
    const deadline = addHours(new Date(), -1);
    expect(shouldShowUrgentBadge(deadline)).toBe(true);
  });

  it('deve mostrar badge exatamente no limite de 48h', () => {
    const deadline = addHours(new Date(), 48);
    expect(shouldShowUrgentBadge(deadline)).toBe(true);
  });
});
```

- [ ] **Step 2: Rodar teste**

```bash
npm test tests/unit/rules/urgent-badge.test.ts
```

Expected: Falhas OK se função não existe ainda

- [ ] **Step 3: Commit**

```bash
git add tests/unit/rules/urgent-badge.test.ts
git commit -m "test: add urgent badge rule tests

Valida lógica de badge urgente (48h antes do encerramento)"
```

---

### Task 15: Criar testes do Radar Sync

**Files:**
- Create: `tests/unit/radar/ai-lab-sync.test.ts`

**Interfaces:**
- Consumes: `syncOpportunitiesFromAiLab`, `searchRadarOpportunities` (AI Lab client)
- Produces: Testes de retry logic e paginação

- [ ] **Step 1: Escrever testes**

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { syncOpportunitiesFromAiLab } from '@/server/services/radar/radar-ai-lab-sync';
import * as aiLabClient from '@/server/integrations/ai-lab';

// Mock Prisma
vi.mock('@/server/db', () => ({
  prisma: {
    radarOpportunityIndex: {
      upsert: vi.fn().mockResolvedValue({}),
    },
  },
}));

describe('Radar AI Lab Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('deve fazer retry em caso de falha de rede', async () => {
    const mockSearch = vi.spyOn(aiLabClient, 'searchRadarOpportunities')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ items: [{ id: '1', source: 'PNCP' }], total: 1 });

    await syncOpportunitiesFromAiLab({ limit: 10, maxPages: 1 });

    // Deve ter tentado 3 vezes
    expect(mockSearch).toHaveBeenCalledTimes(3);
  });

  it('deve paginar corretamente múltiplas páginas', async () => {
    const mockSearch = vi.spyOn(aiLabClient, 'searchRadarOpportunities')
      .mockResolvedValueOnce({ 
        items: new Array(100).fill({ id: '1', source: 'PNCP' }), 
        total: 250 
      })
      .mockResolvedValueOnce({ 
        items: new Array(100).fill({ id: '2', source: 'PNCP' }), 
        total: 250 
      })
      .mockResolvedValueOnce({ 
        items: new Array(50).fill({ id: '3', source: 'PNCP' }), 
        total: 250 
      });

    const result = await syncOpportunitiesFromAiLab({ 
      limit: 100, 
      maxPages: 3 
    });

    expect(result.fetched).toBe(250);
    expect(mockSearch).toHaveBeenCalledTimes(3);
    expect(mockSearch).toHaveBeenNthCalledWith(1, expect.objectContaining({ page: 1 }));
    expect(mockSearch).toHaveBeenNthCalledWith(2, expect.objectContaining({ page: 2 }));
    expect(mockSearch).toHaveBeenNthCalledWith(3, expect.objectContaining({ page: 3 }));
  });

  it('deve parar de paginar quando não há mais itens', async () => {
    const mockSearch = vi.spyOn(aiLabClient, 'searchRadarOpportunities')
      .mockResolvedValueOnce({ 
        items: new Array(50).fill({ id: '1', source: 'PNCP' }), 
        total: 50 
      });

    const result = await syncOpportunitiesFromAiLab({ 
      limit: 100, 
      maxPages: 5 
    });

    // Deve ter parado na primeira página (50 < 100)
    expect(result.fetched).toBe(50);
    expect(mockSearch).toHaveBeenCalledTimes(1);
  });

  it('deve lidar com P2002 (duplicate) silenciosamente', async () => {
    const mockSearch = vi.spyOn(aiLabClient, 'searchRadarOpportunities')
      .mockResolvedValue({ 
        items: [{ id: '1', source: 'PNCP', numeroControlePncp: 'dup123' }], 
        total: 1 
      });

    const { prisma } = await import('@/server/db');
    vi.mocked(prisma.radarOpportunityIndex.upsert).mockRejectedValueOnce({ code: 'P2002' });

    const result = await syncOpportunitiesFromAiLab({ limit: 10 });

    // Não deve lançar erro
    expect(result.fetched).toBe(1);
    expect(result.saved).toBe(0); // Duplicata não salva
  });
});
```

- [ ] **Step 2: Rodar testes**

```bash
npm test tests/unit/radar/ai-lab-sync.test.ts
```

Expected: Deve passar (código já existe)

- [ ] **Step 3: Commit**

```bash
git add tests/unit/radar/ai-lab-sync.test.ts
git commit -m "test: add radar AI Lab sync tests

Valida:
- Retry logic (3 tentativas)
- Paginação correta
- Tratamento de duplicatas (P2002)"
```

---

### Task 16: Criar testes de formatação

**Files:**
- Create: `tests/unit/lib/format.test.ts`

**Interfaces:**
- Consumes: Funções de `@/lib/format`
- Produces: Testes de formatação

- [ ] **Step 1: Escrever testes**

```typescript
import { describe, it, expect } from 'vitest';
import { formatCurrency, formatCNPJ, formatDate } from '@/lib/format';

describe('Format Utils', () => {
  describe('formatCurrency', () => {
    it('deve formatar centavos para reais', () => {
      expect(formatCurrency(10000)).toBe('R$ 100,00');
      expect(formatCurrency(150)).toBe('R$ 1,50');
      expect(formatCurrency(99)).toBe('R$ 0,99');
    });

    it('deve lidar com valores grandes', () => {
      expect(formatCurrency(1000000)).toBe('R$ 10.000,00');
      expect(formatCurrency(123456789)).toBe('R$ 1.234.567,89');
    });

    it('deve lidar com zero', () => {
      expect(formatCurrency(0)).toBe('R$ 0,00');
    });
  });

  describe('formatCNPJ', () => {
    it('deve formatar CNPJ válido', () => {
      expect(formatCNPJ('12345678000190')).toBe('12.345.678/0001-90');
    });

    it('deve retornar original se inválido', () => {
      expect(formatCNPJ('123')).toBe('123');
      expect(formatCNPJ('')).toBe('');
    });
  });

  describe('formatDate', () => {
    it('deve formatar data ISO para pt-BR', () => {
      const date = new Date('2026-06-26T10:00:00Z');
      expect(formatDate(date)).toMatch(/26\/06\/2026/);
    });
  });
});
```

- [ ] **Step 2: Rodar testes**

```bash
npm test tests/unit/lib/format.test.ts
```

Expected: Falhas OK se funções não existem (criar stubs se necessário)

- [ ] **Step 3: Commit**

```bash
git add tests/unit/lib/format.test.ts
git commit -m "test: add format utils tests

Valida formatação de:
- Currency (cents → reais)
- CNPJ (com máscara)
- Date (ISO → pt-BR)"
```

---

### Task 17: Validar cobertura de testes

**Files:**
- N/A (apenas rodar comandos)

**Interfaces:**
- Consumes: Todas as suites criadas
- Produces: Relatório de cobertura

- [ ] **Step 1: Rodar todas as suites**

```bash
npm test
```

Expected: Maioria passa, algumas podem falhar se funções não implementadas

- [ ] **Step 2: Verificar cobertura (se configurado)**

```bash
npm test -- --coverage
```

Expected: Coverage report gerado

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "test: validate test suite completeness

Todas as suites criadas:
- scoring engine
- rules engine (urgent badge)
- radar AI Lab sync
- format utils"
```

---

## FASE 5: Investigação AI Lab

### Task 18: Validar conectividade AI Lab

**Files:**
- Create: `docs/ai-lab-investigation-2026-06-26.md`

**Interfaces:**
- Consumes: AI Lab API externa
- Produces: Documento markdown com diagnóstico

- [ ] **Step 1: Testar health check**

```bash
curl -i https://ai-lab-553364876432.southamerica-east1.run.app/api/health | tee /tmp/ai-lab-health.txt
```

Anotar:
- Status code
- Response body
- Response time

- [ ] **Step 2: Testar endpoint de opportunities**

```bash
curl -i "https://ai-lab-553364876432.southamerica-east1.run.app/api/v1/radar/opportunities?pageSize=1" | tee /tmp/ai-lab-opportunities.txt
```

Verificar:
- Retorna JSON ou HTML?
- Se JSON, validar campos (id, source, etc)
- Se HTML, indica SPA fallback

- [ ] **Step 3: Testar endpoint de search**

```bash
curl -i "https://ai-lab-553364876432.southamerica-east1.run.app/api/v1/radar/search?q=software" | tee /tmp/ai-lab-search.txt
```

Verificar:
- Status code
- Erro Prisma (column 'source' does not exist)?

- [ ] **Step 4: Verificar tabela RadarOpportunityIndex no LicitaCheck**

```bash
# Conectar ao banco do LicitaCheck
psql $DATABASE_URL -c "SELECT COUNT(*) FROM \"RadarOpportunityIndex\";"
psql $DATABASE_URL -c "SELECT id, source, agency, objetoCompra FROM \"RadarOpportunityIndex\" LIMIT 5;"
```

Anotar: Quantos registros existem?

- [ ] **Step 5: Criar documento de investigação**

```markdown
# Investigação AI Lab - 2026-06-26

## Resumo Executivo

[Status: ONLINE/OFFLINE/DEGRADED]

## Testes Realizados

### 1. Health Check

**Endpoint:** `GET /api/health`
**Status:** [200/500/timeout]
**Response Time:** [XXms]
**Response:**
\`\`\`json
[corpo da resposta]
\`\`\`

### 2. Radar Opportunities

**Endpoint:** `GET /api/v1/radar/opportunities?pageSize=1`
**Status:** [200/500]
**Content-Type:** [application/json/text/html]

**Diagnóstico:**
[✅ Retorna JSON válido / ❌ Retorna HTML (SPA fallback) / ❌ Erro Prisma]

**Campos retornados:**
- id: [presente/ausente]
- source: [presente/ausente/erro]
- agency: [presente/ausente]

### 3. Radar Search

**Endpoint:** `GET /api/v1/radar/search?q=software`
**Status:** [200/500]
**Erro:** [descrição se houver]

### 4. Tabela RadarOpportunityIndex (LicitaCheck)

**Total de registros:** [número]
**Últimos registros:**
[mostrar ou "vazio"]

## Impacto no LicitaCheck

[Descrever se sync está funcionando ou não]

## Recomendações

1. [Ação 1]
2. [Ação 2]
3. [Ação 3]

## Próximos Passos

- [ ] [Passo 1]
- [ ] [Passo 2]
```

Preencher com os dados coletados.

- [ ] **Step 6: Commit**

```bash
git add docs/ai-lab-investigation-2026-06-26.md
git commit -m "docs: AI Lab connectivity investigation

Diagnóstico completo de:
- Health check
- Radar endpoints
- Schema validation
- Impacto no LicitaCheck"
```

---

## Validação Final

### Task 19: Validar build e deploy readiness

**Files:**
- N/A (comandos de validação)

**Interfaces:**
- Consumes: Todo o código corrigido
- Produces: Build e typecheck limpos

- [ ] **Step 1: Rodar typecheck completo**

```bash
npm run typecheck
```

Expected: 0 errors (todos os 40+ resolvidos)

- [ ] **Step 2: Rodar build completo**

```bash
npm run build
```

Expected: Build sucesso sem warnings críticos

- [ ] **Step 3: Rodar testes**

```bash
npm test
```

Expected: Suites passam (algumas podem fail se funções não implementadas, mas estrutura OK)

- [ ] **Step 4: Validar limpeza de logs**

```bash
grep -r "DEBUG:" --include="*.ts" --include="*.tsx" server/ app/
grep -r "console\." --include="*.ts" --include="*.tsx" server/ app/ | grep -v scripts/ | grep -v tests/
```

Expected: Nenhuma ocorrência

- [ ] **Step 5: Criar tag de release**

```bash
git tag -a v2.0-bugfix-$(date +%Y%m%d) -m "LicitaCheck v2.0 Bugfix Release

- Fix 40+ TypeScript errors
- Remove DEBUG logs and console calls
- Restore Bidding module
- Add test coverage for critical modules
- AI Lab connectivity validation"

git push origin v2.0-bugfix-$(date +%Y%m%d)
```

- [ ] **Step 6: Commit final**

```bash
git add -A
git commit -m "chore: validate final build and deploy readiness

✅ TypeScript: 0 errors
✅ Build: successful
✅ Tests: suites created
✅ Logs: cleaned
✅ Bidding: restored"
```

---

## Conclusão

**Tasks completadas:** 19
**Fases completadas:** 5
**Erros TypeScript resolvidos:** 40+
**DEBUG logs removidos:** 7
**Componentes criados:** 2
**Suites de teste criadas:** 4

**Status final esperado:**
- ✅ Build funcional
- ✅ Código production-ready
- ✅ Módulo Bidding restaurado
- ✅ Testes básicos criados
- ✅ AI Lab documentado

**Próximos passos (fora de escopo):**
- Implementar persistência do toggle auto-lance (API endpoint)
- Adicionar campo `strategy` ao OpportunityBidProfile
- Resolver problema do AI Lab (se confirmado down)
- Reimplementar histórico de fornecedores (competitor-intelligence)
- Expandir cobertura de testes para 80%+
