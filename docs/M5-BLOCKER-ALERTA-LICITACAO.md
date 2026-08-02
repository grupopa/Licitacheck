# M5 — STRUCTURAL BLOCKER: Missing alerta-licitacao-service

> **Data**: 2026-07-31
> **Status**: BLOQUEIO DOCUMENTADO
> **Tipo**: Arquivo referenciado mas inexistente

---

## Evidência

`server/services/radar/radar-opportunity-service.ts` (linha 118) importa:

```typescript
import { searchAlertaLicitacao, mapAlertaLicitacaoToRadarItem } from "@/server/services/radar/alerta-licitacao-service";
```

Porém o arquivo `server/services/radar/alerta-licitacao-service.ts` **NÃO EXISTE**:

```
$ ls server/services/radar/alerta-licitacao-service.ts
No such file or directory
```

## Impacto

- `npm run typecheck` falha com `TS2307: Cannot find module`
- A decomposição M5C não pode prosseguir corretamente:
  - `radar-search-orchestrator.ts` precisa do mesmo import
  - TypeScript reporta erro ao compilar
  - O arquivo original também está quebrado (não é problema novo)

## Causa Provável

O arquivo foi criado como untracked (`? server/services/radar/alerta-licitacao-service.ts` no status git em 2026-07-31) e posteriormente removido pelo usuário ou por outro processo. O import permaneceu no código.

## Correção Proposta

**Opção A (recomendada)**: Implementar `alerta-licitacao-service.ts` como um módulo completo com:
- `searchAlertaLicitacao(query, uf, pageSize)` — busca no AlertaLicitacao
- `mapAlertaLicitacaoToRadarItem(rawItem)` — mapeia item para `PncpSearchItem`
- Testes unitários
- Baseado no padrão dos outros connectors (querido-diario, licitanet)

**Opção B**: Remover o import e o fallback AlertaLicitacao do search (mudança de comportamento — NÃO recomendado sem aprovação).

## Recomendação

Opção A. O sistema depende deste fallback para busca ampla quando PNCP retorna poucos resultados. Sem ele, a busca Radar perde recall.

## Bloqueio

M5C (search orchestrator) permanece bloqueado até que este arquivo exista.

---

**Fim do Blocker Report.**
