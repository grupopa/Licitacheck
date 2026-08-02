# MODULE 4 — DOMAIN MODEL: Public Bidding Identity

> **Data**: 2026-07-31
> **Objetivo**: Formalizar o conceito de identidade de licitação como componente de domínio.
> **Status**: AGUARDANDO APROVAÇÃO

---

## 1. Definição

Uma **Public Bidding Identity** é a representação normalizada de uma contratação pública
brasileira, composta por identificadores, metadados e fontes que permitem rastrear,
deduplicar e exibir uma licitação de forma consistente entre módulos do sistema.

---

## 2. Identificadores

### 2.1 Identificador Único (PNCP Control Number)

| Campo | Tipo | Descrição |
|---|---|---|
| `pncpControlNumber` | `String` | Identificador único no PNCP. Formato: `{cnpjOrgao}-1-{sequencialCompra}/{ano}` |
| `numeroControlePNCP` | `String` | Alias legado — mesmo valor que `pncpControlNumber` |

**Invariantes**:
- Formato: `XXXXXXXXXXXXXX-N-NNNNNN/YYYY` (14 dígitos CNPJ + `-1-` + sequencial 6 dígitos + `/` + ano 4 dígitos)
- Unicidade global: dois registros nunca podem ter o mesmo `pncpControlNumber`
- Não pode ser nulo em registros que vieram do PNCP
- É a chave primária de busca e deduplicação

### 2.2 Número Público (Public Label)

| Campo | Tipo | Descrição |
|---|---|---|
| `publicBiddingNumber` | `String` | Número do edital/pregão/dispensa (ex: "157") |
| `publicBiddingYear` | `String` | Ano do edital (ex: "2026") |
| `publicBiddingLabel` | `String` | Label completo (ex: "Pregão Eletrônico nº 157/2026") |

**Invariantes**:
- `publicBiddingLabel` = `{tipo} nº {number}/{year}` quando number+year existem
- `publicBiddingNumber` é sempre uma string numérica (1-6 dígitos)
- `publicBiddingYear` é sempre 4 dígitos começando com "20"
- Label pode ser null quando o número não foi identificado
- Label NUNCA deve conter o `modalidadeId` como número (anti-pattern detectado)

### 2.3 Modalidade e Tipo

| Campo | Tipo | Descrição |
|---|---|---|
| `publicBiddingModality` | `String` | Modalidade base (ex: "Pregão", "Dispensa", "Concorrência") |
| `publicBiddingType` | `String` | Tipo completo (ex: "Pregão Eletrônico", "Dispensa Eletrônica") |

**Invariantes**:
- Modalidade é sempre uma das: Pregão, Dispensa, Concorrência, Inexigibilidade, Leilão, Concurso, Credenciamento, Diálogo Competitivo, Chamamento Público
- Tipo deriva da modalidade + modo disputa (Eletrônico/Presencial)
- Tipo é sempre mais específico que modalidade

### 2.4 Modo de Disputa

| Campo | Tipo | Descrição |
|---|---|---|
| `disputeMode` | `String` | Modo de disputa (ex: "Eletrônico", "Presencial", "Aberto", "Fechado") |
| `priceRegistration` | `Boolean` | Se é SRP (Registro de Preços) |

**Invariantes**:
- `disputeMode` é derivado de `modoDisputa` ou `modoDisputaNome` no PNCP
- `priceRegistration` é booleano, nunca null quando derivado de campo estruturado

---

## 3. Fontes (Sources)

### 3.1 Hierarquia de Fontes

| Prioridade | Source | Descrição | Confiança |
|---|---|---|---|
| 1 | `pncp_structured_data` | Campos estruturados da API PNCP (numeroCompra, anoCompra) | high |
| 2 | `pncp_title` | Título visível do PNCP (regex extrai número/ano) | high |
| 3 | `pncp_html` | HTML da página PNCP (regex extrai de texto) | medium |
| 4 | `object_text` | Texto do objeto da compra (regex extrai) | medium |
| 5 | `attachment_text` | Texto extraído de editais/anexos (regex extrai) | medium |
| 6 | `api_fields` | Campos de APIs auxiliares (ComprasGov, etc.) | medium |
| 7 | `manual` | Entrada manual do usuário | low |
| 8 | `fallback` | Sem identificador público identificado | low |

### 3.2 Regras de Resolução

1. **Estruturado > Título > HTML > Objeto > Anexo > API > Manual > Fallback**
2. **Confiança alta** (structured + title) → label confiável
3. **Confiança média** (html, object, attachment) → label com ressalva
4. **Confiança baixa** (manual, fallback) → "Número público não identificado"
5. **Nunca promover `modalidadeId`** como número de edital (anti-pattern)

---

## 4. Regras de Normalização

### 4.1 Modalidade

| Input do PNCP | Output normalizado |
|---|---|
| "Pregão Eletrônico" | modality="Pregão", type="Pregão Eletrônico" |
| "Pregão Presencial" | modality="Pregão", type="Pregão Presencial" |
| "Dispensa de Licitação" + "Eletrônico" | modality="Dispensa", type="Dispensa Eletrônica" |
| "Dispensa de Licitação" | modality="Dispensa", type="Dispensa de Licitação" |
| "Concorrência Eletrônica" | modality="Concorrência", type="Concorrência Eletrônica" |
| "Inexigibilidade" | modality="Inexigibilidade", type="Inexigibilidade" |

### 4.2 Número

- Remove prefixos (Edital nº, PE nº, Disp. nº, etc.)
- Extrai número (1-6 dígitos)
- Extrai ano (4 dígitos, padrão "20XX")
- Ano pode ser inferido de `anoCompra` quando ausente no padrão

---

## 5. Fontes Externas

| Fonte | Tipo de Dado | Identificador |
|---|---|---|
| **PNCP** | API REST | `pncpControlNumber` |
| **ComprasGov** | API REST | `processoCompra` (diferente do PNCP) |
| **DOU/Diário Oficial** | Scraping | Não tem identificador único |
| **Querido Diário** | API | Não tem identificador único |
| **Portais Estaduais** | Scraping | Formato varia por portal |
| **SICAF** | API | `numeroProcesso` |
| **LicitNet** | API | Identificador próprio |

**Invariantes cross-fonte**:
- `pncpControlNumber` é único entre PNCP e ComprasGov (ComprasGov mapeia para PNCP)
- Portais estaduais NÃO têm `pncpControlNumber` — usam regex + fallback
- DOU/Diário Oficial NÃO têm identificador de licitação — apenas clipping

---

## 6. Invariantes de Unicidade

### 6.1 Deduplicação

| Regra | Critério |
|---|---|
| **Primary** | `pncpControlNumber` idêntico → mesma licitação |
| **Secondary** | `publicBiddingNumber` + `publicBiddingYear` + `publicBiddingModality` + órgão → mesma licitação |
| **Tertiary** | `objetoCompra` similar + mesmo órgão + mesmo período → candidato a duplicata |

### 6.2 Campos Órfãos

| Campo | Sem `pncpControlNumber` | Com `pncpControlNumber` |
|---|---|---|
| `publicBiddingLabel` | Pode ser null | Deve ser populado |
| `publicBiddingNumber` | Pode ser null | Deve ser populado |
| `publicBiddingYear` | Pode ser null | Deve ser populado |
| `publicBiddingModality` | Pode ser null | Deve ser populado |

---

## 7. Output (PublicBiddingIdentity)

```typescript
type PublicBiddingIdentity = {
  // Identificadores
  publicBiddingLabel: string | null;    // "Pregão Eletrônico nº 157/2026"
  publicBiddingNumber: string | null;   // "157"
  publicBiddingYear: string | null;     // "2026"
  pncpControlNumber: string | null;     // "83021808000182-1-000180/2026"

  // Modalidade
  publicBiddingModality: string | null; // "Pregão"
  publicBiddingType: string | null;     // "Pregão Eletrônico"
  disputeMode: string | null;           // "Eletrônico"
  priceRegistration: boolean | null;    // false

  // Metadados
  pncpVisibleTitle: string | null;
  buyerName: string | null;
  buyerUnit: string | null;
  location: string | null;
  proposalStartAt: string | null;
  proposalEndAt: string | null;
  estimatedValue: number | null;

  // Rastreabilidade
  source: PublicBiddingIdentitySource;
  confidence: "high" | "medium" | "low";
  rawCandidates: PublicBiddingIdentityCandidate[];

  // Aliases (compatibilidade)
  publicLabel: string | null;
  publicNumber: string | null;
  publicYear: string | null;
  modality: string | null;
};
```

---

## 8. Consumers (Quem usa este domínio)

| Módulo | Consumo |
|---|---|
| `app/opportunities/page.tsx` | `resolvePublicBiddingIdentityFromAnalysis` + `formatPublicBiddingDisplay` |
| `app/agenda/page.tsx` | `resolvePublicBiddingIdentityFromAnalysis` + `formatPublicBiddingDisplay` |
| `app/ferramentas/precificacao/page.tsx` | `resolvePublicBiddingIdentityFromAnalysis` + `formatPublicBiddingDisplay` |
| `app/api/opportunities/[id]/intelligence/route.ts` | `resolvePublicBiddingIdentityFromAnalysis` + `formatPublicBiddingDisplay` |
| `server/services/analysis-service.ts` | `resolvePublicBiddingIdentity` |
| `server/services/analysis/analysis-edital-service.ts` | `resolvePublicBiddingIdentity` |
| `server/services/analysis-snapshot-service.ts` | `resolvePublicBiddingIdentityFromAnalysis` + `formatPublicBiddingDisplay` |
| `server/services/opportunity/opportunity-intake-metadata.ts` | `resolvePublicBiddingIdentity` |
| `server/services/agenda/opportunity-agenda-service.ts` | `resolvePublicBiddingIdentity` |
| `server/services/radar/radar-card-mapping.ts` | Usa campos da identity |
| `components/analyses/*` | Renderiza labels da identity |

**Total**: 16 consumers diretos, 324 referências no código.

---

## 9. Anti-Patterns Detectados

| Anti-Pattern | Onde | Impacto |
|---|---|---|
| `modalidadeId` como número de edital | `resolvePublicBiddingIdentity` | Produz labels como "68" em vez de "157/2026" |
| `publicLabel` duplicado de `publicBiddingLabel` | Tipo `PublicBiddingIdentity` | Redundância — alias desnecessário |
| `modality` duplicado de `publicBiddingType` | Tipo `PublicBiddingIdentity` | Redundância — alias desnecessário |
| 5 fontes diferentes para o mesmo dado | Input types | Complexidade desnecessária |

---

## 10. Estratégia de Migração

### O que mudar

1. **Mover `resolve-public-bidding-identity.ts`** de `src/lib/bidding/` para `server/shared/bidding-identity/`
2. **Separar responsabilidades**:
   - `identity-resolver.ts` — resolução de identidade (regex, normalização)
   - `identity-types.ts` — tipos e interfaces
   - `identity-display.ts` — formatação para exibição
   - `identity-patterns.ts` — padrões regex
3. **Consolidar input**: reduzir de 50+ campos para ~20 campos essenciais
4. **Remover aliases redundantes** (publicLabel, modality)
5. **Atualizar consumers** (16 arquivos)
6. **Manter backward compatibility** via re-export temporário

### O que NÃO mudar

- Comportamento de resolução (mantém regex patterns existentes)
- Hierarquia de fontes
- Formato de output
- Testes existentes (7 casos)

---

## 11. Critérios de Aceite

- [ ] `server/shared/bidding-identity/` criado com 4 arquivos
- [ ] Tipos formalizados (sem aliases redundantes)
- [ ] Input consolidado (redução de campos)
- [ ] 16 consumers atualizados
- [ ] `src/lib/bidding/` removido
- [ ] Todos os 7 testes existentes passam
- [ ] Regressão: zero behavior changes
- [ ] Documentação atualizada

---

**Fim do Domain Model — Module 4.**
