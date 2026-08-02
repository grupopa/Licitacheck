# VALIDATOR DEPENDENCY GRAPH — Module 3

> **Data**: 2026-07-31
> **Purpose**: Map all validation dependencies, duplications, and dead code.

---

## 1. Source Map

```
lib/validators.ts (60 schemas)
├── import @/lib/cnpj (isValidCnpj)
├── import @/lib/constants (OPPORTUNITY_PIPELINE_STAGES, PLAN_KEY_LABELS)
├── import @/lib/security/password-policy (PASSWORD_POLICY_HINT)
│
├── server/shared/validation/ (NEW)
│   ├── import @/lib/cnpj
│   ├── export constraints, messages, shared-schemas
│
├── app/api/*/route.ts (57 routes import lib/validators.ts)
│
├── components/*/ (7 components import lib/validators.ts)
│
└── server/services/radar/radar-preference-personalization-service.ts
```

---

## 2. Schema Dependency Graph

### Auth schemas

```
loginSchema ──────────────────────► emailSchema (shared)
                                   passwordSchema (shared)
                                   consumers: app/api/auth/login, components/auth/login-form

forgotPasswordSchema ─────────────► emailSchema (shared)
                                   consumers: app/api/auth/forgot-password, components/auth/forgot-password-form

resetPasswordSchema ──────────────► passwordSchema (shared)
                                   consumers: app/api/auth/reset-password

registerSchema ───────────────────► emailSchema (shared)
                                   passwordSchema (shared)
                                   nameSchema (shared)
                                   consumers: app/api/auth/register, components/auth/register-form

resendVerificationSchema ─────────► emailSchema (shared)
                                   consumers: app/api/auth/resend-verification, components/auth/resend-verification-form
```

### Account schemas

```
accountProfileSchema ─────────────► nameSchema (shared)
                                   consumers: app/api/account, components/account/account-profile-form

accountChangePasswordSchema ──────► passwordSchema (shared)
                                   consumers: app/api/account/password, components/account/account-security-password
```

### Analysis schemas

```
newAnalysisSchema ────────────────► cnpjSchema (shared)
                                   consumers: app/api/analyses, components/analyses/new-analysis-wizard

newOpportunityAnalysisSchema ─────► consumers: app/api/analyses
```

### Proposal schemas

```
proposalSaveSchema ───────────────► consumers: app/api/proposals, components/proposals
```

### Radar schemas

```
radarSearchSchema ────────────────► consumers: app/api/radar/opportunities
radarPreferencesSchema ───────────► consumers: app/api/radar/preferences, components/radar
```

---

## 3. Dead Code (0 consumers)

| Schema | Evidence |
|---|---|
| `opportunityPipelineStageSchema` | grep shows 0 imports outside lib/validators.ts |
| `proposalItemSchema` | grep shows 0 imports outside lib/validators.ts |
| `adminManagedPageKeySchema` | grep shows 0 imports outside lib/validators.ts |

**Action**: Move to `legacy/validation/` (git history check needed before removal).

---

## 4. Duplications

### Email validation

```
lib/validators.ts (8 schemas):    .email("Informe um e-mail válido.")
server/shared/validation (1):     .email(INVALID_EMAIL) → matches
app/api/contact/route.ts:         .email() → DIFFERENT (no message)
app/api/auth/validate-desktop:    .email() → DIFFERENT (no message)
app/api/admin/support-tickets:    .email() → DIFFERENT (no message)
```

### Password validation

```
lib/validators.ts (5 schemas):    .min(8, PASSWORD_POLICY_HINT)
server/shared/validation (1):     .min(PASSWORD_MIN_LENGTH, PASSWORD_MIN_HINT) → matches
```

### CNPJ validation

```
lib/validators.ts (3 schemas):    .refine(isValidCnpj, "Informe um CNPJ válido.")
server/shared/validation (1):     .refine(isValidCnpj, INVALID_CNPJ) → matches
```

---

## 5. Inconsistencies

### Message accents

```
lib/validators.ts line 221:    "Informe um e-mail valido." (no accent)
lib/validators.ts line 101:    "Informe um e-mail válido." (with accent)
server/shared/messages.ts:     INVALID_EMAIL = "Informe um e-mail válido." (with accent)
```

### Max lengths

```
loginSchema email:     max 160
registerSchema email:  max 180
shared emailSchema:    max 180 (CONSTRAINTS.EMAIL_MAX_LENGTH)
→ loginSchema will need update to use shared (max 180)
```

### Name constraints

```
registerSchema name:   min 3, max 120
accountProfile name:   min 3, max 120
shared nameSchema:     min 1, max 180 (CONSTRAINTS.NAME_MAX_LENGTH)
→ shared is MORE permissive (intentional)
→ registerSchema keeps min 3 locally
```

---

## 6. Migration Strategy

### Phase 1: Shared primitives (DONE)
- Created `server/shared/validation/`
- Constraints, messages, shared-schemas
- Regression test suite

### Phase 2: Fix inconsistencies
- Update lib/validators.ts to use shared constants
- Fix accent inconsistencies
- Padronize max lengths

### Phase 3: Move dead code
- 3 schemas → `legacy/validation/`

### Phase 4: Migrate consumers
- Update 57 API routes to import from server/shared/validation (gradually)
- Update 7 frontend components

### Phase 5: Consolidate lib/validators.ts
- lib/validators.ts becomes thin — re-exports from server/shared/validation
- Each domain schema stays in its module (admin, analysis, etc.)

---

**Fim do Validator Dependency Graph.**
