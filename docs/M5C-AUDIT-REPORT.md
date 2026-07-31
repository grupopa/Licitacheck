# M5C — AUDITORIA ARQUITETURAL
# radar-search-orchestrator.ts

> **Data**: 2026-07-31
> **Escopo**: Auditoria técnica apenas — sem alterações
> **Linhas**: 1.879
> **Arquivo**: `server/application/radar/search/radar-search-orchestrator.ts`

---

## 1. Quantidade de Métodos

**22 funções** (20 internas + 2 exportadas)

---

## 2. Mapa de Responsabilidades

### Exported Functions

| # | Função | Linhas | Responsabilidade | Categoria |
|---|---|---|---|---|
| 1 | `searchRadarOpportunities` | 297-783 | Orquestração principal de busca | **Orquestração** |
| 2 | `resolveModalityIdsFromText` | 1306-1318 | Converte texto de modalidade em IDs | **Parsing** |

### Internal Functions

| # | Função | Linhas | Responsabilidade | Categoria |
|---|---|---|---|---|
| 3 | `fetchSinglePncpPurchase` | 241-295 | HTTP GET para API PNCP | **PNCP** |
| 4 | `searchRadarOpportunitiesFromIndex` | 784-1204 | Busca índice + semântica + LLM + filtros + ranking + scoring | **Busca+LLM+Filtros+Ranking+Scoring** |
| 5 | `pruneRadarSearchCache` | 1205-1225 | Limpa cache in-memory de busca | **Cache** |
| 6 | `buildRadarPersistentScope` | 1226-1262 | Constrói chave de escopo para cache | **Cache** |
| 7 | `buildScopeToken` | 1263-1271 | Normalização de string | **Utilidades** |
| 8 | `resolveModalityIdsForRadarSearch` | 1272-1305 | Converte modalidade em IDs (interno) | **Parsing** |
| 9 | `resolveRadarOnlyOpenFlag` | 1319-1322 | Resolve flag de filtro | **Filtros** |
| 10 | `resolveRadarRequestModalityScopes` | 1323-1338 | Resolve escopos de modalidade | **Filtros** |
| 11 | `resolveRadarAdvancedFilters` | 1339-1356 | Parse filtros avançados | **Filtros** |
| 12 | `resolveSelectedUfsForRadarSearch` | 1357-1365 | Normaliza UFs selecionadas | **Filtros** |
| 13 | `resolveCityIbgeCodeForRadarSearch` | 1366-1442 | HTTP GET para API IBGE | **Infraestrutura** |
| 14 | `resolveRadarPagesPerScope` | 1443-1485 | Calcula profundidade de páginas | **Orquestração** |
| 15 | `fetchRadarSearchSupplement` | 1486-1621 | Fetch PNCP search integrado | **PNCP** |
| 16 | `mapPncpIntegratedSearchItemToRadarSearchItem` | 1622-1680 | Mapeamento PNCP → Radar | **Conversão** |
| 17 | `parseIntegerLike` | 1682-1707 | Parse inteiro | **Parsing** |
| 18 | `parseNumberLike` | 1708-1729 | Parse número | **Parsing** |
| 19 | `readRadarPersistentCache` | 1730-1779 | Leitura de cache Prisma | **Cache+Persistência** |
| 20 | `writeRadarPersistentCache` | 1780-1813 | Escrita de cache Prisma | **Cache+Persistência** |
| 21 | `pruneRadarPersistentCacheIfNeeded` | 1814-1829 | Limpeza de cache Prisma | **Cache+Persistência** |
| 22 | `matchesRadarScopeFilter` | 1830-1879 | Filtro de escopo de busca | **Filtros** |

---

## 3. Distribuição por Categoria

| Categoria | Qtd | Linhas |
|---|---|---|
| **Orquestração** | 2 | ~530 |
| **Busca** (misturada com LLM, filtros, ranking) | 1 | 421 |
| **Cache** | 3 | ~90 |
| **Cache+Persistência** (Prisma) | 3 | ~150 |
| **PNCP** | 2 | ~200 |
| **Filtros** | 5 | ~120 |
| **Parsing** | 3 | ~80 |
| **Conversão** | 1 | ~60 |
| **Utilidades** | 1 | ~10 |
| **Infraestrutura** (IBGE API) | 1 | ~80 |
| **Código morto** | 3 vars | ~10 |

---

## 4. Module-level State

| # | Variável | Tipo | Usado? | Categoria |
|---|---|---|---|---|
| 1 | `radarLogger` | Logger | ✅ | Infraestrutura |
| 2 | `radarAnalysisStartInFlight` | `Map<string, Promise>` | ❌ **MORTO** | — |
| 3 | `radarSearchCache` | `Map<string, {expiresAt, result}>` | ✅ | Cache |
| 4 | `radarPrefetchCache` | `Map<string, {expiresAt, value}>` | ❌ **MORTO** | — |
| 5 | `radarPrefetchInflight` | `Map<string, Promise>` | ❌ **MORTO** | — |
| 6 | `radarCityCodeCache` | `Map<string, {code, expiresAt}>` | ✅ | Cache |
| 7 | `radarStatsCache` | `Map<string, {expiresAt, ...}>` | ✅ | Cache |
| 8 | `pncpModalityMatchers` | `Array<{tokens, modalityIds}>` | ✅ | Configuração |
| 9 | `lastRadarPersistentCachePruneAt` | `number` | ✅ | Cache state |

---

## 5. Re-exports

| Source | Qtd | Funções |
|---|---|---|
| `radar-index-sync` | 10 | sync, status, upsert, trigger, inFlight, etc. |
| `radar-detail-service` | 16 | detail, map, fetch, normalize, withTimeout, etc. |
| `radar-server-types` | 13 types | Todos os tipos de Radar |

**Problema**: re-exports criam acoplamento indireto — consumidores importam do orchestrator em vez dos módulos reais.

---

## 6. Violações Encontradas

### 6.1 Violação de SRP (Severity: ALTA)

**Método**: `searchRadarOpportunitiesFromIndex` (421 linhas)
**Responsabilidades** (5+):
- Busca por índice (Prisma WHERE+ORDER+TAKE)
- Busca semântica (pgvector)
- Expansão LLM (expandSearchQuery)
- Construção de cláusulas WHERE
- Filtros de escopo
- Ranking por similaridade semântica
- Cache de estatísticas
- Deduplicação
- Mapeamento para cards
- Personalização (applyRadarPersonalizationToOpportunities)
- Score fit (buildRadarOpportunityDecision)
- Prefetch de top resultados

**Recomendação**: Decompor em:
- `search-index-builder.ts` — construção de cláusulas Prisma
- `search-semantic-ranker.ts` — busca semântica + reranking
- `search-result-mapper.ts` — mapeamento rows → cards
- `search-stats-aggregator.ts` — stats cache + aggregation

### 6.2 Violação de DIP (Severity: MÉDIA)

**Problema**: Acesso direto ao Prisma
**Métodos afetados**: `searchRadarOpportunitiesFromIndex` (8 refs: count, findMany)
**Recomendação**: Extrair queries para `search-repository.ts`

**Problema**: Acesso direto à API IBGE
**Método**: `resolveCityIbgeCodeForRadarSearch` (fetch para servicodados.ibge.gov.br)
**Recomendação**: Extrair para `server/infra/providers/ibge/`

### 6.3 Código Morto (Severity: BAIXA)

| Variável | Linha | Status |
|---|---|---|
| `radarAnalysisStartInFlight` | 214 | Declarada, zero uso |
| `radarPrefetchCache` | 217 | Declarada, zero uso |
| `radarPrefetchInflight` | 218 | Declarada, zero uso |

**Recomendação**: Remover as 3 variáveis.

### 6.4 Re-exports Excessivos (Severity: MÉDIA)

26 funções re-exportadas de outros módulos.
**Recomendação**: Consumidores devem importar diretamente dos módulos fonte (radar-index-sync, radar-detail-service).

### 6.5 Parsing Duplificado (Severity: BAIXA)

`parseIntegerLike` e `parseNumberLike` são duplicados de `server/shared/` ou `radar-utils`.
**Recomendação**: Importar de shared ou utils.

---

## 7. Acesso a Recursos Externos

| Recurso | Qtd | Métodos |
|---|---|---|
| **Prisma** (banco) | 8 refs | `searchRadarOpportunitiesFromIndex`, `readRadarPersistentCache`, `writeRadarPersistentCache`, `pruneRadarPersistentCacheIfNeeded` |
| **PNCP API** (HTTP) | 1 URL | `fetchSinglePncpPurchase` |
| **IBGE API** (HTTP) | 1 URL | `resolveCityIbgeCodeForRadarSearch` |
| **Redis** | 0 | — |
| **LLM** (chamada indireta) | 2 refs | `expandSearchQuery`, `semanticSearchRadarOpportunities` |
| **Embeddings** (chamada indireta) | 1 ref | `semanticSearchRadarOpportunities` |

---

## 8. Dependências Indevidas

| Dependência | Motivo | Módulo Recomendado |
|---|---|---|
| `prisma` (banco direto) | Search não deveria persistir | `server/application/radar/search/search-repository.ts` |
| `fetchJson` (IBGE) | Infraestrutura não pertence a search | `server/infra/providers/ibge/` |
| `radar-index-sync` re-exports | Cria acoplamento indireto | Consumidores importam diretamente |
| `radar-detail-service` re-exports | Cria acoplamento indireto | Consumidores importam diretamente |

---

## 9. Código Morto

| Item | Tipo | Recomendação |
|---|---|---|
| `radarAnalysisStartInFlight` | Variável | Remover |
| `radarPrefetchCache` | Variável | Remover |
| `radarPrefetchInflight` | Variável | Remover |
| Imports de `radarPrefetchCacheTtlMs`, `radarPrefetchCacheMaxEntries` | Constantes | Remover (não usadas neste arquivo) |

---

## 10. Métodos Que Deveriam Estar em Outro Módulo

| Método | Módulo Atual | Módulo Recomendado | Motivo |
|---|---|---|---|
| `readRadarPersistentCache` | orchestrator | `server/infra/cache/` | Acesso a banco é infraestrutura |
| `writeRadarPersistentCache` | orchestrator | `server/infra/cache/` | Acesso a banco é infraestrutura |
| `pruneRadarPersistentCacheIfNeeded` | orchestrator | `server/infra/cache/` | Acesso a banco é infraestrutura |
| `resolveCityIbgeCodeForRadarSearch` | orchestrator | `server/infra/providers/ibge/` | HTTP externo |
| `mapPncpIntegratedSearchItemToRadarSearchItem` | orchestrator | `server/application/radar/pncp/` | Mapeamento PNCP |
| `fetchSinglePncpPurchase` | orchestrator | `server/application/radar/pncp/` | Chamada PNCP |
| `fetchRadarSearchSupplement` | orchestrator | `server/application/radar/pncp/` | Chamada PNCP |
| `parseIntegerLike` | orchestrator | `server/shared/` | Parsing genérico |
| `parseNumberLike` | orchestrator | `server/shared/` | Parsing genérico |

---

## 11. Helpers Privados Reutilizáveis

| Helper | Reutilizável? | Onde |
|---|---|---|
| `buildScopeToken` | ✅ | Qualquer módulo com escopos |
| `parseIntegerLike` | ✅ | Qualquer módulo com parsing |
| `parseNumberLike` | ✅ | Qualquer módulo com parsing |
| `matchesRadarScopeFilter` | ✅ | Qualquer módulo com filtros de Radar |

---

## 12. Dependências Circulares

**Nenhuma** detectada neste arquivo.

---

## 13. Avaliação Final

### O arquivo é um orquestrador?

**Parcialmente.** `searchRadarOpportunities` é um orquestrador legítimo — coordena cache, busca, fallback, diagnóstico. Porém, `searchRadarOpportunitiesFromIndex` **não é orquestração** — é uma implementação monolítica de busca+semântica+LLM+filtros+ranking+scoring+persistência.

### Nota Arquitetural: **5.5/10**

| Aspecto | Nota | Justificativa |
|---|---|---|
| SRP | 4/10 | `searchRadarOpportunitiesFromIndex` (421 linhas, 12+ responsabilidades) |
| DIP | 5/10 | Prisma direto (8 refs), IBGE HTTP direto |
| Código morto | 3/10 | 3 variáveis módulo-level não usadas |
| Re-exports | 4/10 | 26 re-exports criam acoplamento indireto |
| Separação de concerns | 5/10 | Cache/PNCP/LLM/Prisma misturados no search |
| Naming | 8/10 | Funções bem nomeadas |
| Comentários | 7/10 | Comentários úteis em pontos-chave |
| Helpers | 7/10 | Helpers limpos mas deveriam ser shared |

### Grau de Prioridade: **MÉDIA-ALTA**

Não é urgente (o código funciona), mas acumula dívida técnica.

### Recomendação: **SIM, deve ser dividido futuramente**

Mas **NÃO** é bloqueante para M5F.

---

## 14. Decisão M5C

**M5C pode ser considerado concluído** com as seguintes ressalvas:

1. A fachada `radar-opportunity-service.ts` (132 linhas) está limpa ✅
2. O search orchestrator contém lógica legítima de busca ✅
3. Violações são de granularidade, não de arquitetura fundamental ✅
4. Não há dependências circulares ✅
5. O código funciona e está testado ✅

**Recomendação**: registrar as 3 variáveis mortas e os re-exports como dívida técnica a resolver em refatoração futura (não bloqueante).

---

**Fim da Auditoria — M5C.**
