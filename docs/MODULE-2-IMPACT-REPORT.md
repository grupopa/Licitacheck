# MODULE 2 — SCORING ENGINE IMPACT REPORT

> **Data**: 2026-07-31
> **Status**: AGUARDANDO APROVAÇÃO
> **Branch base**: `codex/module-1-shared-utils` (tag `core-migration-m1`)

---

## 1. Resumo Executivo

Existem **duas engines de scoring incompatíveis** no sistema. Elas calculam scores
diferentes para a mesma oportunidade e são consumidas por caminhos distintos:

| | Engine A (legado) | Engine B (moderna) |
|---|---|---|
| **Localização** | `server/domain/scoring/` + `server/services/scoring/` | `src/lib/opportunities/scoring/` |
| **Arquivos** | 5 | 6 |
| **Linhas** | 828 | 1.373 |
| **Modelo** | Weighted sum 6 fatores (0-10) | Multi-fator com rules + explainability |
| **Consumers** | 1 rota API + 1 domain file | 8 componentes + 1 teste |
| **Testes** | 2 arquivos (176 linhas) | 1 arquivo (250 linhas) |

**Decisão proposta**: Consolidar em **Engine B** (mais completa, explicável,
multi-fator), migrada para `server/radar/scoring/`. Engine A será removida.

---

## 2. Análise Detalhada — Engine A (legado)

### Arquivos

| Arquivo | LOC | Função |
|---|---|---|
| `server/services/scoring/scoring-types.ts` | 75 | Tipos, weights, penalties |
| `server/services/scoring/feature-engine.ts` | 374 | Cálculo de features (queries Prisma) |
| `server/services/scoring/scoring-service.ts` | 262 | Cache + score history |
| `server/services/scoring/index.ts` | 7 | Re-exports |
| `server/domain/scoring/scoring-engine.ts` | 110 | Cálculo puro |

### Exports Públicos

| Export | Consumers | Descrição |
|---|---|---|
| `calculateScore(opportunityId, userId)` | `app/api/scoring/route.ts` | Score completo com cache + history |
| `getCachedScore` | nenhum | Cache getter |
| `cacheScore` | nenhum | Cache setter |
| `calculateFeatures` | `scoring-service.ts` (interno) | Features do score |
| `computeScoreRaw` | `scoring-engine.ts` (interno) | Soma ponderada |
| `applyPenalties` | `scoring-engine.ts` (interno) | Penalidades |
| `computeTopFatores` | `scoring-engine.ts` (interno) | Top 3 fatores |
| `buildScoringResult` | `scoring-engine.ts` (interno) | Resultado completo |
| `gerarExplicacao` | `scoring-service.ts` (interno) | Explicação textual |
| `ScoringFeatures/ScoringResult/...` | `scoring-engine.ts` + service | Tipos |

### Consumers Diretos

| Consumer | Import |
|---|---|
| `app/api/scoring/route.ts` | `calculateScore` |
| `server/domain/scoring/scoring-engine.ts` | types + weights |

### Testes

| Teste | Cobertura |
|---|---|
| `tests/feature-engine.test.ts` (110 linhas) | `calculateFeatures` com mocks Prisma |
| `tests/scoring-service-cache.test.ts` (66 linhas) | Cache + score history |

**Observação**: Engine A está **quase morta** — 1 único consumer real (`/api/scoring`).
Todos os componentes radar usam Engine B.

---

## 3. Análise Detalhada — Engine B (moderna)

### Arquivos

| Arquivo | LOC | Função |
|---|---|---|
| `src/lib/opportunities/scoring/opportunity-score.types.ts` | 157 | Tipos |
| `src/lib/opportunities/scoring/opportunity-score-rules.ts` | 422 | Regras de scoring |
| `src/lib/opportunities/scoring/opportunity-score-engine.ts` | 542 | Engine principal |
| `src/lib/opportunities/scoring/opportunity-score-explain.ts` | 173 | Explainability |
| `src/lib/opportunities/scoring/opportunity-card-presenter.ts` | 56 | Apresentação |
| `src/lib/opportunities/scoring/index.ts` | 23 | Re-exports |

### Exports Mais Usados

| Export | Consumers | Descrição |
|---|---|---|
| `buildOpportunityQuickScore` | radar-utils, panel, favorites | Score 0-10 por oportunidade |
| `buildOpportunityScoreUserProfile` | 5 componentes + teste | Perfil do usuário |
| `calculateOpportunityPriority` | radar-utils, panel | Prioridade |
| `OpportunityScoreUserProfile` (type) | 6 componentes | Tipo |
| `OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY` | use-radar-favorites | Feedback |
| `buildOpportunityCardScorePresentation` | radar-utils | Apresentação card |

### Consumers

| # | Consumer | Tipo |
|---|---|---|
| 1 | `components/radar/radar-utils.ts` | runtime |
| 2 | `components/radar/radar-opportunities-panel.tsx` | runtime |
| 3 | `components/radar/use-radar-favorites.ts` | runtime |
| 4 | `components/radar/use-radar-import.ts` | type-only |
| 5 | `components/radar/radar-opportunity-card.tsx` | type-only |
| 6 | `components/radar/radar-opportunity-card-compact.tsx` | type-only |
| 7 | `components/radar/radar-pdf-export.tsx` | type-only |
| 8 | `components/shared/opportunity-card-v2.tsx` | type-only |
| 9 | `tests/opportunity-score-engine.test.ts` | teste |

### Testes

| Teste | Cobertura |
|---|---|
| `tests/opportunity-score-engine.test.ts` (250 linhas) | `buildOpportunityQuickScore` + perfil |

---

## 4. Comparação Técnica

### Modelo de Cálculo

| Aspecto | Engine A | Engine B |
|---|---|---|
| Inputs | `ScoringFeatures` (6 features numéricas) | `OpportunityScoreInput` (objeto completo) |
| Score | 0-10 weighted sum | 0-10 multi-factor |
| Explicabilidade | Top 3 fatores | Recomendação + razão + warning |
| Perfil usuário | NÃO usa | Usa (`OpportunityScoreUserProfile`) |
| Hard blocks | NÃO tem | Tem (`detectHardBlock`) |
| Cache | Sim (in-memory) | NÃO tem |
| Score history (DB) | Sim (`ScoreHistory`) | NÃO tem |
| Deadlines | via feature | Nativo (`getDaysUntilDeadline`) |
| Sector fit | via feature | Nativo (`scoreAdherence`) |

### Diferenças Críticas de Comportamento

1. **Engine A** calcula features via queries Prisma (`calculateFeatures`) e usa
   pesos fixos (`SCORING_WEIGHTS`).

2. **Engine B** recebe o objeto `OpportunityScoreInput` já montado e aplica regras
   modulares (adherence, commercial, urgency, risk, complexity, competitive).

3. **Engine B** gera recomendação acionável (`RECOMENDADO`, `CAUTELA`,
   `NAO_PRIORIZAR`) — Engine A só gera número + risco.

4. **Engine A** salva em `ScoreHistory` (audit trail no DB). Engine B não.

---

## 5. Decisão: Consolidar em Engine B + Adaptações

### Por que Engine B

1. **8 consumers reais** vs 1 da Engine A
2. **Explicabilidade completa** — recomendação, razão, warning
3. **Perfil do usuário** — personalização real
4. **Hard blocks** — deal breakers
5. **Modelo modular** — rules separadas por domínio
6. **Já testada** (250 linhas de testes)

### Adaptações Necessárias

A Engine B não tem: **cache** e **score history no DB**. Precisamos adicionar:

| Adaptação | Responsabilidade | Onde |
|---|---|---|
| Cache in-memory + Redis | `server/radar/scoring/score-cache.ts` | NOVO |
| Score history (DB) | `server/radar/scoring/score-history.ts` | NOVO |
| API route `/api/scoring` | Atualizar para nova engine | Atualizar |

---

## 6. Plano de Migração

### Estratégia (commits atômicos)

| # | Commit | Ação | Risco |
|---|---|---|---|
| 1 | Mover Engine B para `server/radar/scoring/` | `git mv src/lib/opportunities/scoring/* → server/radar/scoring/` | Baixo |
| 2 | Atualizar 8 consumers frontend | trocar import de `@/src/lib/...` para `@/server/radar/scoring` | Baixo |
| 3 | Atualizar teste | `tests/opportunity-score-engine.test.ts` | Baixo |
| 4 | Criar adaptador cache + history | `score-cache.ts`, `score-history.ts` | Médio |
| 5 | Atualizar `/api/scoring` route | usar nova engine + cache + history | Médio |
| 6 | Remover Engine A | `git rm server/domain/scoring/ server/services/scoring/` | Baixo |
| 7 | Remover `src/lib/opportunities/scoring/` | confirmar zero consumers antes | Baixo |

### Ordem crítica

1. Primeiro mover Engine B (sem remover nada)
2. Atualizar consumers
3. Adicionar cache/history ao novo local
4. Migrar `/api/scoring` para nova engine
5. **Só então** remover Engine A (1 único consumer já migrado)
6. Remover src/ legacy

---

## 7. Impacto

### Arquivos Alterados

| Arquivo | Ação |
|---|---|
| 8 componentes frontend | import path atualizado |
| `app/api/scoring/route.ts` | usa nova engine + cache |
| `tests/opportunity-score-engine.test.ts` | import path atualizado |
| `tests/feature-engine.test.ts` | **removido** (Engine A) |
| `tests/scoring-service-cache.test.ts` | **removido** (Engine A) ou migrado |

### Arquivos Criados

| Arquivo | Descrição |
|---|---|
| `server/radar/scoring/` (6 arquivos movidos) | Engine consolidada |
| `server/radar/scoring/score-cache.ts` | Cache |
| `server/radar/scoring/score-history.ts` | Score history |

### Arquivos Removidos

| Arquivo | Linhas |
|---|---|
| `server/domain/scoring/` (4 arquivos) | 828 |
| `server/services/scoring/` (5 arquivos) | 828 total |
| `src/lib/opportunities/scoring/` (6 arquivos) | 1.373 (movidos) |

### Banco

Nenhuma alteração de schema. `ScoreHistory` continua existindo.

---

## 8. Risco e Mitigação

### Risco Principal: Comportamento visível ao usuário

O `/api/scoring` passa de Engine A (weighted sum) para Engine B (multi-fator).
Scores podem mudar.

**Mitigação**:
- Feature flag `SCORING_ENGINE_V2=true|false`
- Comparar scores das duas engines em staging com dados reais
- Rollback: reverter flag

### Risco: Testes quebrados

`tests/feature-engine.test.ts` e `tests/scoring-service-cache.test.ts` testam
Engine A. Ao remover Engine A, esses testes precisam ser migrados ou removidos.

**Mitigação**: Migrar `scoring-service-cache.test.ts` para testar o novo
`score-cache.ts`. Remover `feature-engine.test.ts` (Engine A feature extractor
não será usado — Engine B recebe input estruturado).

### Risco: Bundle size

Engine B é 1.373 linhas vs 828 da Engine A. Ao mover para `server/`, o frontend
pode aumentar bundle se imports não forem tree-shakeable.

**Mitigação**: Mover para `server/` e manter exports type-only separados.
Verificar `npm run build` após migração.

---

## 9. Rollback

| Cenário | Ação |
|---|---|
| Typecheck falha | `git revert` commit específico |
| Testes falham | `git revert` commit específico |
| Score visivelmente errado | Feature flag `SCORING_ENGINE_V2=false` |
| Build quebra | `git revert` último commit |

---

## 10. Critérios de Aceite

- [ ] `server/radar/scoring/` existe com Engine B consolidada
- [ ] 8 consumers frontend usam `@/server/radar/scoring`
- [ ] `/api/scoring` usa Engine B
- [ ] Cache + score history funcionando
- [ ] `server/domain/scoring/` removido
- [ ] `server/services/scoring/` removido
- [ ] `src/lib/opportunities/scoring/` removido
- [ ] Zero imports de `@/src/lib/opportunities/scoring`
- [ ] Zero imports de `@/server/services/scoring`
- [ ] `npm run typecheck` PASS
- [ ] `npm run lint` PASS
- [ ] `npm test` — sem novas falhas
- [ ] `npm run build` PASS
- [ ] MIGRATION-BOARD atualizado

---

## 11. Perguntas para Aprovação

1. **Concorda em consolidar em Engine B** (multi-fator, recomendação, explicável) e remover Engine A (weighted sum)?

2. **Feature flag** `SCORING_ENGINE_V2` — aceita como estratégia de rollback?

3. **Testes da Engine A**: concorda em remover `feature-engine.test.ts` e migrar `scoring-service-cache.test.ts` para o novo cache?

4. **Score history**: Engine B deve manter escrita em `ScoreHistory` quando chamada pelo `/api/scoring`?

---

**Fim do Impact Report — Módulo 2.**
