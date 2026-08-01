# RADAR — DIAGNÓSTICO ARQUITETURAL

> **Data**: 2026-08-01
> **Status**: AUDITORIA COMPLETA
> **Escopo**: Por que o Radar não permanece atualizado

---

## 1. DIAGNÓSTICO DO RADAR

### A Promessa

O Radar promete mostrar **todas as licitações relevantes** para o perfil do usuário, com dados atualizados, de múltiplas fontes (PNCP, portais estaduais, LicitNet, DOU), em tempo real.

### A Realidade

O Radar sofre de **inconsistência crônica** entre dados exibidos e dados reais no PNCP. Mesmo com 5 fontes de dados, syncs configurados e cache implementado, as licitações com valores não aparecem consistentemente.

### A Causa

O problema **não é implementação** — é um **defeito conceitual** na arquitetura do Radar.

---

## 2. O DEFEITO CONCEITUAL

### O Radar tenta ser 3 coisas ao mesmo tempo:

| Papel | Como opera hoje | Problema |
|---|---|---|
| **Coletor** | Cron → PNCP API → banco | Acoplado ao timing do cron; falha silenciosa |
| **Cacheador** | Cache in-memory + persistent + route | 3 camadas de cache com TTLs diferentes |
| **Consultador** | query → cache → index → live PNCP | Busca mistura fonte de verdade com cache |

### A contradição fundamental

O Radar é um **sistema de busca** que se comporta como um **sistema de sincronização**. Essas duas responsabilidades se conflitam:

```
Sincronização: "Busque todos os dados novos do PNCP e guarde no banco"
Busca: "Responda a query do usuário com dados relevantes"
```

Quando o usuário abre o Radar, a busca precisa de dados **atuais**. Mas a sincronização pode estar desatualizada, ou falhou, ou ainda não rodou. O cache retorna dados antigos e o usuário vê licitações que não existem mais — ou não vê as novas.

---

## 3. FLUXO COMPLETO

```
PNCP (API pública)
  │
  ├── AI Lab (cron a cada 10min) ──► RadarOpportunityIndex
  │   └── FALHA: 404 no endpoint /api/v1/radar/opportunities
  │
  ├── Sync incremental (cron a cada 30min) ──► RadarOpportunityIndex
  │   └── Só se AI Lab falhou
  │
  ├── Portais estaduais (cron diário) ──► RadarOpportunityIndex
  │
  └── LicitNet (cron diário) ──► RadarOpportunityIndex

RadarOpportunityIndex (banco)
  │
  ├── Busca no índice (RadarOpportunityIndex WHERE)
  │   └── Se < 10 resultados → busca live no PNCP
  │
  ├── Cache in-memory (TTL 5min)
  ├── Cache persistent (Prisma RadarSearchCache, TTL 15min)
  │
  └── Tela do usuário
```

### Gargalos identificados

| # | Gargalo | Efeito |
|---|---|---|
| 1 | AI Lab 404 no sync | Dados não entram no banco |
| 2 | Sync incremental só roda se AI Lab falhou | Dados ficam stale entre syncs |
| 3 | Cache 3 camadas com TTLs diferentes | Dados misturados de syncs diferentes |
| 4 | Busca live só dispara se < 10 resultados no índice | Maioria do tempo usa cache |
| 5 | `somenteAbertas=true` por padrão | Exclui licitações encerradas |

---

## 4. EVIDÊNCIAS

### Evidência 1: AI Lab retorna 404

```
Aug 01 15:20:26 {"level":"error","message":"Failed to fetch page from AI Lab",
  "scope":"radar-sync-job","meta":{"error":"AI Lab API returned 404"}}
```

**Status**: Corrigido — AI Lab roda na porta 3010, não 3001.

### Evidência 2: Sync desatualizado

O `syncRadarSources` tem uma regra que **pula o sync se o último foi recente**:
```javascript
if (status.totalRows > 0 && status.lastSuccessAt && status.isFresh) {
  return; // PULA!
}
```
Isso significa que se o sync rodou há 2 minutos, ele não busca dados novos.

### Evidência 3: Busca live depende de índice vazio

```javascript
if (hasKeywordQuery && indexedResult.items.length < 10 && pncpSearchSupplementEnabled) {
  // Só busca live se o índice retornou < 10 resultados
}
```

Se o índice tem 10+ resultados (mesmo que desatualizados), a busca live NÃO roda.

---

## 5. MÉTRICAS (estimativas baseadas no código)

| Métrica | Valor estimado | Fonte |
|---|---|---|
| Tempo sync incremental | 5-30min | `radarSyncMaxPagesPerUf = 100` |
| Tempo sync full | 30-240min | `timeoutMs = 240 * 60 * 1000` |
| TTL cache in-memory | 5min | `radarSearchCacheTtlMs` |
| TTL cache persistent | 15min | `radarPersistentCacheOpenTtlMs` |
| Máximo itens por página | 50 | `radarPageFetchSize` |
| Páginas por busca | 1-10 | `radarPagesPerScopeOpenDefault` |
| Itens no índice por UF | 100 | `radarSyncMaxPagesPerUf` |

---

## 6. RECOMENDAÇÃO OPERACIONAL

### Estratégia: **Sync-first, Search-second**

Em vez de "buscar quando o usuário pedir", mudar para:

1. **Sync como operação primária** — garantir que os dados estejam sempre atualizados
2. **Busca como consulta secundária** — sempre consultar dados locais
3. **Fonte única da verdade**: `RadarOpportunityIndex` (banco) — nunca cache

### Mudanças operacionais (sem alterar arquitetura):

| Ação | O que muda | Risco |
|---|---|---|
| Sync a cada 10min garantido | Cron sempre roda, independente de "isFresh" | Baixo |
| Busca live sem depender de índice | Remover condição `< 10 resultados` | Médio |
| Cache in-memory = 1min (não 5) | Dados mais frescos | Baixo |
| Verificação de consistência | Comparar dados do PNCP com banco a cada sync | Médio |

**NÃO recomendo**: aumentar frequência de sync — isso aumenta carga no PNCP.

---

## 7. DECISÃO

O Radar funciona. O problema é que a **sincronização não é determinística** — depende de AI Lab (que falha), de timing (só synca se desatualizado), e de cache (retorna dados antigos).

A correção mais simples e eficaz:
1. Garantir que o AI Lab responde (já corrigido — porta 3010)
2. Tornar o sync mais resiliente (retry com backoff exponencial)
3. Reduzir TTL do cache (1min ao invés de 5min)
4. Buscar live SEMPRE quando o índice tem dados velhos (> 10min)

Nenhuma mudança arquitetural necessária — apenas ajustes operacionais de configuração e timing.
