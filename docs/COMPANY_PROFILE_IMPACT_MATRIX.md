# COMPANY PROFILE IMPACT MATRIX
## Análise de Impacto dos Campos Configuráveis

> **Data:** 08/08/2026
> **Objetivo:** Validar quais campos justificam UI

---

## 1. MATRIZ DE IMPACTO

| Campo | Usado Onde | Peso/Efeito | Usuário Entende? | Deve Ter UI? | Justificativa |
|-------|------------|-------------|------------------|--------------|---------------|
| **keywordHints** | `fit-scoring.ts` | **ALTO** (+score) | ✅ Sim | ✅ **SIM** | Define palavras-chave para matching de oportunidades |
| **areasOfExpertise** | `profile-embedding.ts` | **ALTO** (embedding) | ✅ Sim | ✅ **SIM** | Usado no semantic search via profileEmbedding |
| **primaryCnaeDescription** | `fit-scoring.ts` | **ALTO** (+score) | ✅ Sim | ✅ **SIM** | Keywords do CNAE primário afetam scoring |
| **secondaryCnaeDescriptions** | `fit-scoring.ts` | **MÉDIO** (+score) | ⚠️ Parcial | ✅ **SIM** | Keywords do CNAE secundário |
| **preferredAgencies** | Radar Digest | **MÉDIO** (filtro) | ⚠️ Parcial | ⚠️ **TALVEZ** | Filtra organizações preferenciais |
| **restrictedAgencies** | Radar Digest | **MÉDIO** (exclusão) | ✅ Sim | ⚠️ **TALVEZ** | Exclui organizações restritas |
| **avoidedKeywords** | `analysis-service.ts` | **ALTO** (deal-breaker) | ✅ Sim | ✅ **SIM** | Ignora oportunidades com essas palavras |
| **averageTicketValueCents** | N/A encontrado | ❓ **DESCONHECIDO** | ⚠️ Parcial | ❌ **NÃO** | Campo existe mas não encontrado uso |
| **minimumMarginPercent** | N/A encontrado | ❓ **DESCONHECIDO** | ✅ Sim | ❌ **NÃO** | Campo existe mas não encontrado uso |
| **operationalCapacity** | N/A encontrado | ❓ **DESCONHECIDO** | ⚠️ Parcial | ❌ **NÃO** | Campo existe mas não encontrado uso |
| **profileEmbedding** | Semantic search | **ALTO** (vetor) | ❌ Não | ❌ **NÃO** | Gerado automaticamente, não editável |

---

## 2. DETALHAMENTO POR CAMPO

### 2.1 keywordHints ✅

**Onde é usado:**
```typescript
// fit-scoring.ts
const keywordHints = uniqueByNormalized(
  (input.keywordHints ?? []).map((value) => normalizeRadarLooseText(value))
);
// ...
const keywords = uniqueByNormalized([
  ...preferenceKeywords,
  ...keywordHints,
  ...primaryCnaeKeywords,
  ...secondaryCnaeKeywords
]).slice(0, 64);
```

**Efeito:**
- Adicionado ao pool de keywords para scoring
- Maior match = maior fit score
- Integra com "Preferências salvas"

**Recomendação:** ✅ **MANTER COM UI**
- Prioridade: ALTA
- Usuário entende impacto direto

---

### 2.2 areasOfExpertise ✅

**Onde é usado:**
```typescript
// profile-embedding-pipeline.ts
if (profile.areasOfExpertise && profile.areasOfExpertise.length > 0) {
  parts.push(profile.areasOfExpertise.slice(0, 12).join(", "));
}
```

**Efeito:**
- Usado para gerar `profileEmbedding` (vetor 1536)
- Afeta semantic search de oportunidades
- Mais áreas = melhor matching semântico

**Recomendação:** ✅ **MANTER COM UI**
- Prioridade: ALTA
- Usuário entende que afeta sugestões

---

### 2.3 primaryCnaeDescription ✅

**Onde é usado:**
```typescript
// fit-scoring.ts
const primaryCnaeKeywords = extractRadarFitTokens(input.primaryCnaeDescription, 18);
const keywords = uniqueByNormalized([
  ...preferenceKeywords,
  ...keywordHints,
  ...primaryCnaeKeywords,
  ...
]);
```

**Efeito:**
- Descrição do CNAE primário vira keywords
- Automático via sync CNPJ
- NÃO precisa de UI separada (já vem do CNPJ)

**Recomendação:** ⚠️ **UI JÁ EXISTE NA SYNC CNPJ**
- Vincular à sync CNPJ, não editar manualmente

---

### 2.4 secondaryCnaeDescriptions ✅

**Onde é usado:**
```typescript
// fit-scoring.ts
const secondaryCnaeKeywords = extractRadarFitTokens(
  (input.secondaryCnaeDescriptions ?? []).join(" "),
  40
);
```

**Efeito:**
- Similar ao primary, keywords dos CNAEs secundários
- Automático via sync CNPJ

**Recomendação:** ⚠️ **UI JÁ EXISTE NA SYNC CNPJ**

---

### 2.5 avoidedKeywords ✅

**Onde é usado:**
```typescript
// analysis-service.ts (busca por referências)
avoidedKeywords: true,
```

**Efeito:**
- Usado como deal-breaker
- Oportunidades com essas palavras são filtradas
- Similar a "palavras a evitar"

**Recomendação:** ✅ **MANTER COM UI**
- Prioridade: ALTA
- Usuário entende impacto direto

---

### 2.6 preferredAgencies ⚠️

**Onde é usado:**
- Buscas por `AdminControlQueryService`
- Possibly no radar digest

**Efeito:**
- Filtram/organizam preferências por órgão
- Uso atual não confirmado claramente

**Recomendação:** ⚠️ **VALIDAR USO ANTES DE CRIAR UI**
- Se uso confirmado, criar UI
- Se não usado, remover campo

---

### 2.7 restrictedAgencies ⚠️

**Onde é usado:**
- Similar a preferredAgencies

**Efeito:**
- Exclui órgãos restritos das sugestões

**Recomendação:** ⚠️ **VALIDAR USO ANTES DE CRIAR UI**

---

### 2.8 averageTicketValueCents ❌

**Onde é usado:** **NÃO ENCONTRADO**

**Análise:**
- Campo existe no schema
- Não encontrado em nenhuma query de matching/scoring
- Pode ser para uso futuro ou feature não implementada

**Recomendação:** ❌ **NÃO CRIAR UI AGORA**
- Validar se será usado antes
- Criar como TODO se necessário

---

### 2.9 minimumMarginPercent ❌

**Onde é usado:** **NÃO ENCONTRADO**

**Análise:**
- Campo existe no schema
- Não encontrado em nenhum cálculo de margem
- Margem é calculada em `Proposal.profitMargin`

**Recomendação:** ❌ **NÃO CRIAR UI AGORA**
- Avaliar se aplica ao pós-vitória
- Integração futura com contract margins

---

### 2.10 operationalCapacity ❌

**Onde é usado:** **NÃO ENCONTRADO**

**Análise:**
- Campo existe no schema
- Não encontrado em nenhuma lógica
- String com valores "baixa", "media", "alta"

**Recomendação:** ❌ **NÃO CRIAR UI AGORA**
- Avaliar uso futuro (limitação de volume?)

---

### 2.11 profileEmbedding 🔄

**Onde é usado:**
```typescript
// radar-ai-search-service.ts
// Semantic search usa embeddings
```

**Efeito:**
- Gerado automaticamente de `areasOfExpertise` + `keywordHints`
- Não editável diretamente
- Recalculado quando profile muda

**Recomendação:** ❌ **NÃO MOSTRAR UI**
- É gerado, não configurável
- Mostrar resultado (matches) não o vetor

---

## 3. UI PROPOSTA

### Campos que devem aparecer na UI

| Campo | Tipo de Input | Prioridade |
|-------|---------------|------------|
| keywordHints | Tag input (array) | ALTA |
| areasOfExpertise | Tag input (array) | ALTA |
| avoidedKeywords | Tag input (array) | ALTA |
| preferredAgencies | Multi-select (órgãos) | MÉDIA |
| restrictedAgencies | Multi-select (órgãos) | MÉDIA |

### Campos que NÃO devem aparecer na UI agora

| Campo | Motivo |
|-------|--------|
| averageTicketValueCents | Não usado |
| minimumMarginPercent | Não usado |
| operationalCapacity | Não usado |
| primaryCnaeDescription | Automático via CNPJ |
| secondaryCnaeDescriptions | Automático via CNPJ |
| profileEmbedding | Gerado automaticamente |

---

## 4. INTEGRAÇÃO COM SEARCH/MATCHING

### Fluxo de Dados

```
CNPJ Sync
    │
    ▼
UserBusinessProfile
    ├── primaryCnaeCode + Description ──→ fit-scoring (keywords)
    ├── secondaryCnaeCodes + Descriptions ──→ fit-scoring (keywords)
    │
    ├── areasOfExpertise ──→ profileEmbedding (vector 1536)
    │
    └── keywordHints ──→ fit-scoring + profileEmbedding
                            │
                            ▼
                    Semantic Search
                    (matching opportunities)
```

### Campos que afetam diretamente o matching

1. **keywordHints** → fit-scoring (ALTO)
2. **areasOfExpertise** → profileEmbedding (ALTO)
3. **avoidedKeywords** → deal-breaker (ALTO)
4. **CNAE descriptions** → fit-scoring (via CNPJ sync)

---

## 5. RECOMENDAÇÕES

### Imediato

| Ação | Prioridade |
|------|-----------|
| Criar UI para keywordHints | ALTA |
| Criar UI para avoidedKeywords | ALTA |
| Criar UI para areasOfExpertise | ALTA |
| Validar uso de preferredAgencies/restrictedAgencies | MÉDIA |

### Adiamento

| Campo | Motivo |
|-------|--------|
| averageTicketValueCents | Não usado |
| minimumMarginPercent | Não usado |
| operationalCapacity | Não usado |

### Monitoramento

- Tracking de mudança de campos → Impacto no matching
- A/B test de scoring com/sem cada campo

---

## 6. CONCLUSÃO

**Quantidade de campos com UI necessária:** 3-5 de ~11

**Prioridade:**
1. ✅ keywordHints (ALTA)
2. ✅ areasOfExpertise (ALTA)
3. ✅ avoidedKeywords (ALTA)
4. ⚠️ preferredAgencies (validar uso)
5. ⚠️ restrictedAgencies (validar uso)

**Não criar UI agora:** 6 campos

---

*Matriz criada em 08/08/2026*
