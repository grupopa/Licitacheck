# LicitaCheck Human-Like Functional Audit

Audit date: 2026-04-03  
Environment audited: local dev (`http://localhost:3000`) with seeded demo account

## 1. Executive Summary
- Overall condition: **Partially usable**, but not ready for first customer expansion without immediate fixes.
- Can a real customer use it today? **Yes, with friction and trust risks**. Core auth/navigation/upload flows work, but critical UX/functional defects exist.
- Biggest blockers:
  - Monitoring connection modal crashes on save when provider is `API`/`EMAIL` without required fields.
  - Competitor analysis wizard intermittently skips final step and auto-creates analysis.
  - Free-trial CTAs point to blocked competitor route (`/analyses/new`) and redirect unexpectedly.
- Biggest trust issues:
  - Character corruption (`N?o`, `comunica??o`) and broad PT-BR text quality inconsistency.
  - Technical/provider error details exposed directly to end users in critical AI flows.
- Biggest usability problems:
  - Inconsistent terminology and unclear action outcomes for licitações workflow.
  - Duplicate/redundant actions in upload and decision flows.

## 2. Application Map
- Frontend framework: **Next.js App Router + React 19 + Tailwind**
- Backend/API: **Next route handlers (`app/api/**`) + service layer (`server/services/**`)**
- Auth: **Cookie session** (`server/auth/session.ts`)
- Database/ORM: **PostgreSQL + Prisma**
- Main modules identified:
  - Auth (`/login`, `/register`, password reset, email verification)
  - Dashboard and onboarding
  - Radar + mapa
  - Monitoring v2
  - Competitor analyses (`/analyses`)
  - Opportunity pipeline (`/opportunities`)
  - Reports (`/reports`, printable report pages)
  - Notifications (`/notifications`)
  - Account + privacy center (`/account`)
- Routes tested:
  - Public: `/`, `/pricing`, `/termos`, `/privacidade`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email/pending`
  - Protected (authenticated): `/onboarding`, `/dashboard`, `/radar`, `/mapa`, `/monitoring`, `/analyses`, `/opportunities`, `/reports`, `/notifications`, `/account`
  - Dynamic routes exercised: `/analyses/[id]`, `/analyses/[id]/report`, `/opportunities/new`, `/opportunities/[id]`
- Core flows identified:
  - Visitor -> Login -> Dashboard
  - User -> Create analysis -> Upload docs -> Assistant -> Report
  - User -> Opportunity intake -> Pipeline decision
  - User -> Notifications handling
  - User -> Account update
  - User -> Logout and protected-route redirect

## 3. Functional Status

| Area | Feature | Status | Notes |
|------|---------|--------|-------|
| Public site | Landing + pricing + legal pages | Working | All tested pages returned 200; copy quality issues remain. |
| Auth | Invalid login handling | Working | Correct 401 + clear invalid credentials response. |
| Auth | Valid login | Working | Demo user login works and reaches authenticated area. |
| Auth | Signup API flow | Working | Register endpoint returns `redirectTo=/verify-email/pending`. |
| Auth | Forgot-password request | Working | Endpoint returns privacy-safe success message. |
| Auth | Protected route guard | Working | Unauthenticated access redirects to `/login`. |
| Onboarding | First-use guided CTA | Partially Working | CTA can route user to blocked competitor flow depending on plan. |
| App shell | Header titles by route | Partially Working | `/onboarding` resolves to generic `Workspace`. |
| Dashboard | KPI and navigation panel | Working | Loads and navigates correctly. |
| Competitor flow | New analysis wizard | Broken | Intermittent auto-submit skips final “Observações” step. |
| Competitor flow | Analysis details + tabs | Working | Tabs load; historical/context views available. |
| Competitor flow | Document upload | Working | Upload succeeded and refreshed analysis. |
| Competitor flow | Assistant answer | Partially Working | Works with fallback, but exposes technical provider failures to user. |
| Competitor flow | Reprocess analysis | Working | Action succeeds but can be slow (~30s observed). |
| Opportunity flow | Quick intake upload | Working | File upload enables CTA; intake creates opportunity. |
| Opportunity flow | Pipeline stage mutation | Working | `Aprovar/Rejeitar` PATCH operations succeeded. |
| Opportunity flow | Generate AI report | Partially Working | Current environment returns 503 (`AI_REPORT_UNAVAILABLE`). |
| Reports | Reports index and detail routes | Working | Accessible and rendering expected data. |
| Notifications | Mark one/all as read | Working | Mark-all and refresh behavior worked. |
| Account | Save profile + client validation | Working | Invalid CNPJ correctly blocked client-side. |
| Monitoring | Quick portal detection | Partially Working | Recognized generic fallback for `comprasnet.gov.br`. |
| Monitoring | Save connection modal | Broken | Throws uncaught client error for missing required provider fields. |
| Logout | End session and re-protect routes | Working | Logout works and protected routes redirect again. |
| Billing/Admin | Checkout + admin privacy ops | Not Testable | Not fully exercised end-to-end in this audit turn. |

## 4. Real User Flow Evaluation

### Flow A: Visitor -> Login -> Dashboard
- Result: **Working**
- Notes:
  - Public pages are reachable and clear.
  - Invalid login handled correctly.
  - Authenticated login works and session persists as expected.

### Flow B: User -> Upload edital -> Generate analysis -> View result
- Result: **Partially Working**
- Notes:
  - Document upload succeeds.
  - Main blocker: analysis wizard step transition is unstable; in repeated runs it often jumps to created analysis before “Observações” step is filled.
  - Assistant generates fallback outputs when AI provider fails, but message tone is technical for business users.

### Flow C: User -> Opportunity intake -> Review result
- Result: **Partially Working**
- Notes:
  - Intake upload + analysis creation works.
  - AI report generation returns 503 in current setup, leaving user without clear operational fallback report path.

### Flow D: User -> Review history -> Notifications -> Logout
- Result: **Working**
- Notes:
  - Notifications listing and mark-as-read functioned.
  - Logout and post-logout protection worked as expected.

## 5. Bugs Found

### Bug 1 — Monitoring connection modal crashes without inline validation
- Severity: **Critical**
- Area: Monitoring v2
- How to reproduce:
  1. Open `/monitoring`.
  2. Click `Conectar` or `Reconectar`.
  3. Select provider `API`.
  4. Click `Salvar conexao` without filling API URL.
- Expected result: User sees inline validation error in modal (no crash).
- Actual result: Uncaught page exception (`Informe a URL da API.`); no user-facing recovery message.
- Probable root cause: `buildConnectionConfig` throws in client function and `saveConnection` does not handle sync throw before `fetch`.
- Relevant files:
  - `components/monitoring/monitoring-v2-dashboard.tsx` (save flow + config builder)
- Recommended fix:
  - Replace throws with safe validation state.
  - Render field-level errors in modal.
  - Block submit until required provider fields are valid.

### Bug 2 — Competitor wizard skips final step and auto-creates analysis
- Severity: **Critical**
- Area: Competitor analysis creation
- How to reproduce:
  1. Go to `/analyses/new`.
  2. Fill step 1 and click `Próxima etapa`.
  3. Fill CNPJ in step 2 and click `Próxima etapa`.
  4. Repeat quickly in normal usage.
- Expected result: Step 3 (`Observações`) should open and require explicit final submit.
- Actual result: In repeated runs, user is redirected directly to `/analyses/[id]`, skipping step 3 and creating analysis unexpectedly.
- Probable root cause: Step-change/button swap race around form action transition (`button type` + conditional render) causing unintended submit.
- Relevant files:
  - `components/analyses/new-analysis-wizard.tsx`
- Recommended fix:
  - Keep a single stable action button (`type="button"` always), and call explicit `form.handleSubmit` only on final step.
  - Add deterministic guard to prevent creation unless `stepIndex === final`.

### Bug 3 — Free-trial CTA mismatch sends user to blocked competitor route
- Severity: **High**
- Area: Onboarding/dashboard/analyses CTA coherence
- How to reproduce:
  1. Use a user on `FREE_TRIAL`.
  2. Click `Começar primeira análise` (onboarding) or `Nova análise` (dashboard/analyses pages).
- Expected result: CTA should point to allowed flow (ex.: opportunity/radar) for current plan.
- Actual result: CTA points to `/analyses/new`, but page redirects free-trial users to `/radar`.
- Probable root cause: Plan gating centralized in route page, but CTA routes not plan-aware in multiple screens.
- Relevant files:
  - `app/onboarding/page.tsx`
  - `app/dashboard/page.tsx`
  - `app/analyses/page.tsx`
  - `app/analyses/new/page.tsx`
- Recommended fix:
  - Make CTA target conditional by plan everywhere.
  - Show explicit upgrade/context message before redirecting.

### Bug 4 — Character corruption in registration UX copy
- Severity: **High**
- Area: Auth/register trust
- How to reproduce:
  1. Open `/register`.
  2. Trigger error states or inspect inline copy.
- Expected result: Correct PT-BR text with accents.
- Actual result: Corrupted strings (`N?o foi poss?vel`, `comunica??o`, `J? possui acesso?`).
- Probable root cause: Encoding or source copy corruption in component literals.
- Relevant files:
  - `components/auth/register-form.tsx`
- Recommended fix:
  - Correct all corrupted literals.
  - Add CI copy/lint check for mojibake patterns.

### Bug 5 — AI report generation endpoint returns 503 without business fallback
- Severity: **High**
- Area: Opportunity report generation
- How to reproduce:
  1. Open an opportunity detail page.
  2. Click `Gerar relatorio IA`.
- Expected result: Either report generation success or clear fallback report path for business continuity.
- Actual result: API returns 503 (`AI_REPORT_UNAVAILABLE`) and user sees failure.
- Probable root cause: `requireAiInsight: true` hard requirement with provider dependency, no non-IA fallback for this action path.
- Relevant files:
  - `server/services/analysis-service.ts`
  - `app/api/analyses/[id]/generate-ai-report/route.ts`
  - `components/analyses/generate-ai-report-button.tsx`
- Recommended fix:
  - Offer fallback report mode when provider is unavailable.
  - Improve user-facing remediation (retry conditions, config status, next best action).

### Bug 6 — Onboarding page header displays generic “Workspace”
- Severity: **Medium**
- Area: Navigation consistency
- How to reproduce:
  1. Open `/onboarding`.
  2. Observe top app header title.
- Expected result: Contextual title for onboarding.
- Actual result: Generic fallback title `Workspace`.
- Probable root cause: Missing onboarding mapping in route-header resolver.
- Relevant files:
  - `components/layout/app-shell-client.tsx`
- Recommended fix:
  - Add explicit route metadata for `/onboarding`.

### Bug 7 — Portal detection misses common Comprasnet URL
- Severity: **Medium**
- Area: Monitoring quick detect
- How to reproduce:
  1. Go to monitoring quick detect.
  2. Enter `https://www.comprasnet.gov.br`.
- Expected result: Detect as Compras.gov family portal.
- Actual result: Returns `Portal generico (low)`.
- Probable root cause: Missing `comprasnet.gov.br` in detection patterns.
- Relevant files:
  - `src/config/portal-catalog.ts`
- Recommended fix:
  - Expand detection aliases and normalize legacy domain variants.

### Bug 8 — Duplicate upload actions perform identical behavior
- Severity: **Low**
- Area: Upload UX
- How to reproduce:
  1. Open documents upload zones.
  2. Compare `Selecionar arquivos` and `Arraste ou clique`.
- Expected result: Distinct actions or one clear CTA.
- Actual result: Both buttons trigger same file input click.
- Probable root cause: Redundant CTA design in upload zones.
- Relevant files:
  - `components/analyses/documents-panel.tsx`
  - `components/opportunities/new-opportunity-wizard.tsx`
- Recommended fix:
  - Keep one primary CTA and one textual helper (non-button).

### Bug 9 — Destructive monitoring actions lack confirmation
- Severity: **Low**
- Area: Monitoring operations safety
- How to reproduce:
  1. Click `Remover` on connection or monitored item.
- Expected result: Confirmation dialog or undo pattern.
- Actual result: Immediate deletion request.
- Probable root cause: No confirmation guard in click handlers.
- Relevant files:
  - `components/monitoring/monitoring-v2-dashboard.tsx`
- Recommended fix:
  - Add confirm modal and clear post-action feedback.

## 6. Consultant Perspective Notes
- A consultor de licitações espera linguagem precisa e profissional. Hoje, o produto mistura terminologia forte com textos genéricos e informais (“Jogue o edital...”, “nao lida(s)”), reduzindo credibilidade.
- A jornada de decisão (entrar vs não entrar) está presente, mas a consistência entre planos, CTAs e bloqueios não está madura.
- Exposição de mensagens técnicas de provedor de IA para usuário final prejudica confiança comercial.
- O monitoramento v2 tem potencial alto, mas o fluxo de conexão precisa robustez básica (validação, prevenção de erro e confirmação de ações destrutivas).
- Para operação real em licitações, clareza de status, rastreabilidade de etapas e linguagem formal são obrigatórias para adoção por times comercial/jurídico.

## 7. Final Verdict
- Can LicitaCheck be used by a real customer today? **Pode ser usado em piloto controlado, mas não está pronto para escalar clientes sem correções imediatas.**
- What works well?
  - Base de autenticação e proteção de rotas.
  - Fluxos principais de upload e navegação entre módulos.
  - Pipeline e notificações em operação funcional.
- What breaks trust?
  - Bug crítico no wizard de análise (criação sem confirmação final).
  - Erro não tratado no modal de conexão de monitoramento.
  - Qualidade textual inconsistente/corrompida em áreas críticas.
  - Dependência rígida de IA sem fallback operacional claro.
- What should be fixed first?
  1. Estabilidade do wizard de análise.
  2. Validação/erro tratado no modal de conexão de monitoramento.
  3. Coerência de CTA por plano (free vs pago).
  4. Higienização completa de copy PT-BR e strings corrompidas.
