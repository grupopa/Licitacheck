# MODULE 3 — VALIDATOR INVENTORY REPORT

> **Data**: 2026-07-31
> **Branch base**: `codex/module-2-scoring-consolidation` (tag `core-migration-m2`)
> **Objetivo**: Consolidar validações sem alterar regras de negócio.

---

## 1. Resumo Executivo

| Camada | Schemas Zod | Consumers |
|---|---|---|
| `lib/validators.ts` | 60 schemas | 57 rotas API + 7 components + 1 service |
| Inline em API routes | 86+ definições | locais em rotas |
| `server/` services | 15+ schemas | internos (AI, catalog, monitoring) |
| `components/` forms | 2 schemas | frontend |
| `src/` (monitoring-v2) | 3 schemas | em migração |

**Total estimado**: ~150+ schemas Zod no projeto.

---

## 2. Inventory — `lib/validators.ts` (60 schemas)

### 2.1 Auth (6 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 1 | `loginSchema` | 3 (login route, login form, desktop form) | frontend+api |
| 2 | `forgotPasswordSchema` | 2 (forgot route, forgot form) | frontend+api |
| 3 | `resetPasswordSchema` | 1 (reset route) | api |
| 4 | `registerSchema` | 3 (register route, register form, admin create) | frontend+api |
| 5 | `resendVerificationSchema` | 2 (resend route, resend form) | frontend+api |
| 6 | `adminCreatePortalUserSchema` | 1 (admin create portal user route) | api |

### 2.2 Account (3 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 7 | `accountProfileSchema` | 2 (account route, account profile form) | frontend+api |
| 8 | `accountChangePasswordSchema` | 2 (account password route, security form) | frontend+api |
| 9 | `accountPrivacyPreferencesSchema` | 1 (account privacy route) | api |

### 2.3 Analysis (5 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 10 | `newAnalysisSchema` | 2 (analyses route, new wizard) | frontend+api |
| 11 | `newOpportunityAnalysisSchema` | 1 (analyses route) | api |
| 12 | `uploadDocumentSchema` | 1 (analyses upload route) | api |
| 13 | `updateDocumentSchema` | 1 (analyses document route) | api |
| 14 | `analysisStartSchema` | 1 (analysis start route) | api |
| 15 | `analysisAssistantPromptSchema` | 1 (chat route) | api |

### 2.4 Requirements (2 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 16 | `updateRequirementSchema` | 1 (requirements route) | api |
| 17 | `updateOpportunityPipelineStageSchema` | 1 (pipeline-stage route) | api |

### 2.5 Pipeline (1 schema)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 18 | `opportunityPipelineStageSchema` | 0 (UNUSED) | — |

### 2.6 Proposals (4 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 19 | `proposalProfileSchema` | 1 (proposal route) | api |
| 20 | `proposalItemSchema` | 0 (UNUSED) | — |
| 21 | `proposalSaveSchema` | 2 (proposal route, proposal form) | frontend+api |
| 22 | `proposalDuplicateSchema` | 1 (proposal duplicate route) | api |

### 2.7 Opportunities (4 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 23 | `opportunityQuickIntakeSchema` | 1 (intake route) | api |
| 24 | `opportunityBidProfileUpdateSchema` | 1 (bid profile route) | api |
| 25 | `opportunityBidSimulationSchema` | 1 (bid simulate route) | api |
| 26 | `pipelineAiChatSchema` | 1 (ai-chat route) | api |

### 2.8 Radar (3 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 27 | `radarSearchSchema` | 1 (radar search route) | api |
| 28 | `radarPreferencesSchema` | 2 (preferences route, preferences form) | frontend+api |
| 29 | `radarImportSchema` | 1 (radar import route) | api |

### 2.9 Pricing (3 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 30 | `pricingJobCreateSchema` | 1 (pricing route) | api |
| 31 | `pricingSupplierQuoteSchema` | 1 (supplier quote route) | api |
| 32 | `pricingCostProfileSchema` | 1 (cost profile route) | api |

### 2.10 Qualification (3 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 33 | `qualificationDocumentsQuerySchema` | 1 (qualification query) | api |
| 34 | `qualificationDocumentUpdateSchema` | 1 (qualification update) | api |
| 35 | `qualificationDocumentUploadSchema` | 0 (UNUSED) | — |

### 2.11 Chat (4 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 36 | `chatSessionCreateSchema` | 1 (chat sessions route) | api |
| 37 | `chatSessionsQuerySchema` | 1 (chat sessions query) | api |
| 38 | `chatMessagesQuerySchema` | 1 (chat messages query) | api |
| 39 | `chatSendMessageSchema` | 1 (chat send route) | api |

### 2.12 Notifications (1 schema)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 40 | `notificationsQuerySchema` | 1 (notifications route) | api |

### 2.13 Privacy (2 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 41 | `dataSubjectRequestCreateSchema` | 1 (privacy create route) | api |
| 42 | `accountPrivacyPreferencesSchema` | 1 (account privacy route) | api |

### 2.14 Admin (17 schemas)

| # | Schema | Consumers | Camada |
|---|---|---|---|
| 43 | `adminUpdatePlanSchema` | 1 (admin plans route) | api |
| 44 | `adminUpdateSiteSettingsSchema` | 1 (admin settings route) | api |
| 45 | `adminUpdateUserSchema` | 1 (admin users route) | api |
| 46 | `adminManagedPageKeySchema` | 0 (UNUSED) | — |
| 47 | `adminManagedPageUpdateSchema` | 1 (admin pages route) | api |
| 48 | `adminInternalContentUpdateSchema` | 1 (admin content route) | api |
| 49 | `adminUpdatePortalUserPermissionsSchema` | 1 (admin permissions route) | api |
| 50 | `adminUserLifecycleActionSchema` | 1 (admin lifecycle route) | api |
| 51 | `adminUpdateSubscriptionSchema` | 1 (admin subscriptions route) | api |
| 52 | `adminUpdateCompanyProfileSchema` | 1 (admin companies route) | api |
| 53 | `adminUpdateBidProfileSchema` | 1 (admin bid profile route) | api |
| 54 | `adminUpdateAiRuntimeSchema` | 1 (admin AI route) | api |
| 55 | `adminUpdateAnalysisSchema` | 1 (admin analyses route) | api |
| 56 | `adminUpdateMonitoringItemSchema` | 1 (admin monitoring route) | api |
| 57 | `adminRunMonitoringItemSchema` | 1 (admin monitoring run route) | api |
| 58 | `adminUpdateBillingSessionSchema` | 1 (admin billing route) | api |
| 59 | `adminDataSubjectRequestQuerySchema` | 1 (admin privacy query) | api |
| 60 | `adminUpdateDataSubjectRequestSchema` | 1 (admin privacy update) | api |
| 61 | `adminCreatePrivacyIncidentSchema` | 1 (admin privacy incident create) | api |
| 62 | `adminUpdatePrivacyIncidentSchema` | 1 (admin privacy incident update) | api |

---

## 3. Consumers por Módulo

### Frontend consumers (7 components)

| Componente | Schema importado |
|---|---|
| `components/auth/login-form.tsx` | `loginSchema` |
| `components/auth/register-form.tsx` | `registerSchema` |
| `components/auth/forgot-password-form.tsx` | `forgotPasswordSchema` |
| `components/auth/resend-verification-form.tsx` | `resendVerificationSchema` |
| `components/analyses/new-analysis-wizard.tsx` | `newAnalysisSchema` |
| `components/account/account-profile-form.tsx` | `accountProfileSchema` |
| `components/account/account-security-password.tsx` | `accountChangePasswordSchema` |

**Observação**: 7 schemas são compartilhados entre frontend e backend.

### Backend consumers (57 rotas API)

57 de 248 rotas API importam `lib/validators.ts`.

### Server consumers (1 service)

| Service | Schema |
|---|---|
| `server/services/radar/radar-preference-personalization-service.ts` | `radarPreferencesSchema` |

---

## 4. Schemas NÃO Usados (Dead Code)

| # | Schema | Evidence |
|---|---|---|
| 18 | `opportunityPipelineStageSchema` | 0 consumers em app/, server/, components/ |
| 20 | `proposalItemSchema` | 0 consumers em app/, server/, components/ |
| 35 | `qualificationDocumentUploadSchema` | 0 consumers (verificar name) |
| 46 | `adminManagedPageKeySchema` | 0 consumers em app/, server/, components/ |

**Ação**: Mover para `legacy/` ou remover (com verificação git history).

---

## 5. Duplicações Detectadas

### 5.1 Email validation

| Localização | Pattern | Duplicado? |
|---|---|---|
| `lib/validators.ts` (8 schemas) | `.email("Informe um e-mail válido.")` | Padronizado com mensagens ligeiramente diferentes |
| `app/api/contact/route.ts` | `.email().max(180)` | **Duplicado** — sem mensagem de erro |
| `app/api/auth/validate-desktop/route.ts` | `.email()` | **Duplicado** — sem mensagem |
| `app/api/admin/support-tickets/route.ts` | `.email()` | **Duplicado** — sem mensagem |

**Ação**: Migrar para schemas de `lib/validators.ts` ou criar schemas compartilhados.

### 5.2 CNPJ validation

| Localização | Pattern |
|---|---|
| `lib/validators.ts` (3 schemas) | `.refine((value) => isValidCnpj(value), "Informe um CNPJ válido.")` |
| `lib/cnpj.ts` | `isValidCnpj()` function |

**Status**: OK — CNPJ validation centralizado em `lib/cnpj.ts`, schemas usam `refine`.

### 5.3 Password validation

| Localização | Pattern |
|---|---|
| `lib/validators.ts` (5 schemas) | `.min(8, PASSWORD_POLICY_HINT)` |
| `lib/security/password-policy.ts` | `PASSWORD_POLICY_MIN_LENGTH = 8` |

**Status**: OK — Centralizado, usa constante.

### 5.4 Pipeline stage validation

| Localização | Pattern |
|---|---|
| `lib/validators.ts` | `opportunityPipelineStageSchema = z.enum(OPPORTUNITY_PIPELINE_STAGES)` |
| `lib/opportunity-pipeline.ts` | `OPPORTUNITY_PIPELINE_STAGES` |

**Status**: OK — enum centralizado.

---

## 6. Conflitos Potenciais

### 6.1 Mensagens de erro inconsistentes

```
lib/validators.ts: "Informe um e-mail válido." (com acento)
lib/validators.ts: "Informe um e-mail valido." (sem acento) ← inconsistente
lib/validators.ts: "Use até 120 caracteres" (com acento)
lib/validators.ts: "Use ate 120 caracteres" (sem acento) ← inconsistente
```

**Impacto**: UX inconsistente — algumas rotas mostram com acento, outras sem.

### 6.2 Max length variations

| Schema | email max | name max | notes max |
|---|---|---|---|
| `loginSchema` | 160 | — | — |
| `registerSchema` | 180 | 180 | — |
| `contactSchema` (inline) | 180 | 180 | 2000 |
| `forgotPasswordSchema` | 160 | — | — |

**Impacto**: Validação depende de qual rota é chamada. Frontente e backend podem ter limits diferentes.

---

## 7. Camadas de Execução

| Camada | Localização | Quantidade | Descrição |
|---|---|---|---|
| **Frontend** | `components/*/` | 7 schemas | Usados em formulários React |
| **Frontend+Backend** | `lib/validators.ts` | 60 schemas | Shared — usados em ambos |
| **Backend (API)** | `app/api/*/route.ts` | 86+ inline | Schemas locais nas rotas |
| **Backend (Service)** | `server/*/` | 15+ schemas | Internos de serviços |
| **Middleware** | `server/auth/session.ts` | — | Validação de sessão (não Zod) |
| **Middleware** | `server/security/api-rate-limit.ts` | — | Rate limiting (não Zod) |
| **Prisma** | `prisma/schema.prisma` | 642 constraints | Constraints de banco |

---

## 8. Recomendação para Módulo 3

### Estratégia: Consolidar, não reescrever

1. **Manter `lib/validators.ts`** como fonte para schemas compartilhados (frontend+backend)
2. **Migrar inline schemas** de rotas API para `lib/validators.ts` quando:
   - São usados em mais de 1 rota
   - São complexos (>5 campos)
   - Têm validação customizada (refine)
3. **Manter inline** quando:
   - São simples query params (1-2 campos)
    São específicos daquela rota
4. **Corrigir inconsistências** de mensagens (acentos, max lengths)
5. **Remover dead code** (4 schemas não usados)
6. **Criar shared primitives**: `emailSchema`, `cnpjSchema`, `passwordSchema` em `lib/validators-shared.ts`

### Ordem de execução

| # | Ação | Risco | Commits |
|---|---|---|---|
| 1 | Criar `lib/validators-shared.ts` com primitives compartilhadas | Baixo | 1 |
| 2 | Corrigir inconsistências de mensagens (acentos) | Baixo | 1 |
| 3 | Padronizar max lengths (email: 180, name: 180) | Baixo | 1 |
| 4 | Migrar 4 dead code schemas para `legacy/` | Baixo | 1 |
| 5 | Migrar inline schemas complexos para `lib/validators.ts` | Médio | 1 por grupo |
| 6 | Atualizar imports em rotas | Baixo | 1 |

### O que NÃO fazer

- ❌ Não reescrever schemas do zero
- ❌ Não alterar regras de negócio
- ❌ Não remover schemas que têm consumers
- ❌ Não mudar comportamento de validação

---

## 9. Critérios de Aceite

- [ ] Todos os 60 schemas existem e funcionam
- [ ] 4 dead code schemas movidos para `legacy/` ou removidos
- [ ] Inconsistências de mensagens corrigidas (acentos)
- [ ] Max lengths padronizados
- [ ] `lib/validators-shared.ts` criado com primitives
- [ ] Inline schemas complexos migrados para `lib/validators.ts`
- [ ] Zero typecheck errors
- [ ] Todos os testes existentes passam
- [ ] Nenhum schema removido sem cobertura equivalente

---

**Fim do Validator Inventory Report — Módulo 3.**
