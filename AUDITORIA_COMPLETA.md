# Auditoria Completa — Licitacheck

Data: 2026-04-22
Escopo: repositório completo em `D:\buscacnpj`
Objetivo: avaliar prontidão para ser "100% funcional e vendável" e listar o que falta.

---

## 1. Resumo Executivo

O Licitacheck é um projeto Next.js 16 + Prisma + TypeScript bem estruturado, com um núcleo técnico sólido e uma regra de negócio inegociável já implementada corretamente (o pipeline PDF → TEXTO BRUTO → EXTRAÇÃO → DECISÃO do CLAUDE.md). A parte de produto (landing, onboarding, análises, radar, monitoramento) está funcionalmente pronta. O que separa o estado atual de "vendável" são três frentes bem delimitadas:

1. Monetização destravada (Stripe existe mas está desligado por flag; o trial expira sem cron).
2. Segurança e compliance de credenciais (há chaves reais em `.env` local que precisam ser rotacionadas; falta CSRF, 2FA, rate-limit progressivo).
3. Higiene de engenharia (vitest quebrado no Linux por binding nativo, lint sem `.eslintignore`, zero migrations versionadas, sem CI de typecheck/test em PR).

Nada disso é arquitetural — são ajustes pontuais. Estimativa: 1 a 2 semanas de trabalho focado para estar pronto para vender.

---

## 2. Conformidade com CLAUDE.md (Regra Principal)

**Status: CONFORME — 100%.**

A camada `server/services/pdf-text/` implementa exatamente o pipeline exigido:

| Regra do CLAUDE.md | Onde está | Status |
|---|---|---|
| Usar `pdfjs-dist` como principal | `pipeline.ts:62` → `pdfjs.ts` | OK |
| `pdftotext` (poppler) como fallback | `pipeline.ts:64-66` → `poppler.ts` | OK |
| OCR apenas se necessário | `pipeline.ts:80-88` → `ocr.ts` (dispara se `quality=="bad"` ou `emptyPages>0`) | OK |
| `normalize('NFKC')` | `pdfjs.ts:24,89`, `poppler.ts:25`, `page-builder.ts:19`, `ocr.ts:105` | OK |
| Validar magic bytes `%PDF` | `validation.ts:66` | OK |
| Detectar HTML/XML inválido | `validation.ts:26-33` | OK |
| Bloqueio se texto inválido | `pipeline.ts:90-106` lança `AppError(code: "TEXT_EXTRACTION_FAILED", statusCode: 422)` | OK |
| IA nunca recebe PDF bruto | `run-decision-llm.ts` recebe `ParsedDocument`; clientes em `server/services/ai/*` só aceitam string | OK |

O `Decision Engine` em `server/services/decision/procurement-decision-engine.ts` é determinístico (sem IA), o que é o desenho correto para a regra "na dúvida: ANALISAR, não DESCARTAR".

**Gaps secundários no pipeline (não-bloqueantes):**

- Sem limite explícito de tamanho de arquivo (PDF > 50 MB processa normalmente; risco de custo/memória).
- OCR sem timeout configurável em `ocr.ts` (Tesseract pode travar).
- PNCP sem rate-limit/backoff em `server/services/radar/`.
- Falta cache de estrutura extraída (re-extrai o mesmo anexo em re-análises).
- Testes de OCR não cobrem PDF scaneado real nem PDFs corrompidos.

---

## 3. Estado por Camada

### 3.1 Ingestão / Radar (PNCP)

`server/services/radar/`, `server/services/procurement/`, `server/services/document-providers/`.

- Listagem e detalhes PNCP implementados (`radar-opportunity-service.ts`).
- Anexos: store de metadados (`pncp-attachments-store.ts`), download sob demanda.
- Falta: rate-limit explícito contra a API pública do PNCP, retry com backoff, e processamento automático de anexos (hoje depende de disparo manual ou via job).

### 3.2 Extração Estruturada

`server/services/extraction/` e `server/services/structured-extraction/`.

- Pipeline completo: `pdf-text-extractor.ts` consome o pipeline de texto → `structured-extraction/extractor.ts` parseia campos (data, dinheiro, CNPJ, exigências).
- `requirement-extractor.ts` identifica regras de habilitação.
- Tipagem forte, parsers dedicados, legacy adapter para compatibilidade.

### 3.3 Decision Engine

`server/services/decision/procurement-decision-engine.ts` — avalia PARTICIPAR / CAUTELA / DESCARTAR com base no `ParsedDocument`, de forma determinística. Alinhado com a regra final do CLAUDE.md ("Na dúvida → analisar").

### 3.4 IA

`server/services/ai/` — clientes OpenAI, Gemini, Groq. Todos recebem strings (texto normalizado + contexto estruturado). Não há caminho direto PDF→IA. `analysis-assistant-service.ts` monta o contexto a partir dos dados já extraídos.

### 3.5 Frontend / App

`app/` tem 50+ rotas organizadas:

- **Pronto:** landing (`app/page.tsx`), pricing, onboarding, analyses, opportunities, radar, monitoring, dashboard, mapa, reports, admin (planos, assinaturas, auditoria, monitoramento, usuários, empresas).
- **Placeholder / vazio:** `app/ferramentas/precificacao`, `app/ferramentas/propostas`, `app/admin/analises-ia`.
- **Mocks no código de produção:** componente `MockRow` em `app/page.tsx` (linhas ~179-182) com dados hardcoded (ex.: "Pregão 042/2026"). Para fins de landing tudo bem, mas deve ficar explicitamente marcado como demo.

### 3.6 Autenticação

`server/auth/`, `app/login`, `app/register`, `app/forgot-password`, `app/reset-password`, `app/verify-email`, `app/admin-login`.

- Sessão custom em cookie (não é NextAuth).
- `auth-throttle.ts` existe mas com TTL fixo, sem exponential backoff.
- `AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE` (em `.env`/`.env.example`) permite auto-verificar email se SMTP falhar — abre vetor de bypass.
- Sem CSRF token em rotas POST.
- Sem 2FA (nenhum modelo no schema, nenhuma rota).
- Cookies de sessão não estão com flags `secure`/`httpOnly` explicitamente setadas em todos os pontos (verificar `server/auth/session.ts`).
- Password reset token: checar se `expiresAt` é validado e se o token invalida após o primeiro uso.

### 3.7 Billing

`server/services/billing/`, `app/api/billing/checkout/route.ts`, `app/api/billing/stripe/webhook/route.ts`.

- Stripe está integrado e **o webhook existe e está implementado** (`processStripeWebhook` + `verifyStripeWebhookSignature`).
- Porém, todo o fluxo está gated por `STRIPE_CHECKOUT_ENABLED=false` (em `.env.example` e no ambiente atual). Em produção, precisa ser `true` e com `STRIPE_WEBHOOK_SECRET` configurado.
- Planos modelados em `server/services/billing/plan-service.ts`; trial de 7 dias definido, mas **não há job automático de expiração do trial** (usuário permanece ativo após expirar).
- Admin tem telas de assinaturas/transações/financeiro, então há rota manual para corrigir casos-limite — mas não substitui o webhook em produção.

### 3.8 Admin

`app/admin/*` + `server/admin/`.

- Telas prontas (planos, assinaturas, auditoria, monitoramento, integrações, empresas, usuários, logs, suporte).
- Falta validar que `requireAdminAccess` (ou equivalente) está aplicado em **todas** as rotas `app/api/admin/*` e em todas as pages server-side de `app/admin/*` (hoje há um `AdminAuditLog` que registra ações mas não há certeza de RBAC em 100% dos endpoints).

### 3.9 Schema de Dados

`prisma/schema.prisma` — 51 modelos, cobre User, Subscription, Plan, Analysis, Opportunity, Document, AdminAuditLog, etc.

- **Zero migrations versionadas** em `prisma/migrations/`. Está sendo usado `prisma db push`, o que funciona mas perde o histórico.
- Relacionamentos parecem coerentes; há um ponto frágil: `User.additionalCnpjs` é array de string, sem isolamento real de dados por CNPJ — o que dificulta multi-empresa genuíno.

### 3.10 Testes

`tests/` com 31 testes (Vitest), cobrindo principalmente o pipeline de PDF e a regressão end-to-end.

- **Vitest não executa no Linux atual** por ausência de binding nativo `@rolldown/binding-linux-x64-gnu`. Precisa `npm install --include=optional` ou `npm ci --force`.
- Não há testes automatizados para: auth flow, billing webhook, admin RBAC, rate-limit, CSRF, reset-password expiration.

### 3.11 Build / Typecheck / Lint

- `npm run typecheck` → OK (sem erros).
- `npm run lint` → problemático: ESLint varre `.tmp/` e outras pastas que não deveriam ser linted (falta `.eslintignore`).
- `npm run build` → último build em `build_output.txt` é OK (Dockerfile multi-stage coerente).
- `package.json` tem `"overrides": { "effect": "^3.20.0" }` — indica conflito transitivo que deveria ter uma nota explicando o porquê.

### 3.12 Deploy / Infra

- `Dockerfile`: multi-stage, `node:20-bookworm`, instala Chromium para puppeteer — coerente.
- `railway.json` + `.railwayignore`: prontos para Railway.
- `docker-compose.yml`: serve Postgres local para dev.
- `scripts/` tem os runners agendados (`radar:prewarm`, `radar:digest`, `opportunity-email:process`, `monitoring:run`, `bidding:automation`, `document-validity:alerts`, `opportunities:cleanup`).
- `.github/` tem 3 workflows de cron (chamam endpoints via curl). **Não há workflow de CI em `pull_request`/`push`** rodando typecheck/lint/test. É o maior furo do pipeline de engenharia.

### 3.13 Observabilidade

- `server/logging/logger.ts`: logger estruturado, JSON, com redação de secrets e níveis. Muito bom.
- `server/errors/app-error.ts`: erro tipado com código/statusCode/exposeMessage — padrão consistente de tratamento.
- `app/api/health/route.ts`: checa DB, storage, queue backlog, integrações.
- Falta: métrica de SLA para queue de documentos, integração com provedor externo (Sentry, NewRelic ou Datadog). Para um SaaS pago, errors em produção precisam alertar alguém.

---

## 4. Riscos Críticos (ordem de prioridade)

### P0 — Bloqueadores para vender

| # | Risco | Evidência | Ação |
|---|---|---|---|
| 1 | `.env` local contém API keys reais (OpenAI/OpenRouter, Brevo, SMTP). `.env` está no `.gitignore`, então **não** foi commitado — mas as chaves existem no seu ambiente local e precisam ser rotacionadas antes de qualquer dev externo tocar o repo. | `.env:26,32,51` (4 chaves de produção detectadas) | Rotacionar todas as keys, mover para secrets manager (Railway vars / Doppler), garantir que `.env` continue gitignored, adicionar checker em pre-commit contra padrões de chave. |
| 2 | Monetização desligada. `STRIPE_CHECKOUT_ENABLED=false` impede todo o fluxo de pagamento. Usuário não consegue pagar. | `.env.example:33`; gate em `app/api/billing/stripe/webhook/route.ts:12-21` e `app/api/billing/checkout/route.ts` | Configurar `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CHECKOUT_ENABLED=true` em produção. Testar checkout end-to-end com Stripe CLI. |
| 3 | Trial de 7 dias expira mas não é revogado automaticamente. Usuário continua com acesso após o trial. | `server/services/billing/plan-service.ts` sem job de expiração | Criar `scripts/expire-trials.ts` + cron diário no `.github/workflows/` ou no scheduler do Railway. |
| 4 | Sem CSRF em rotas POST. Qualquer site externo pode disparar ações logadas via cookie. | Nenhuma middleware de CSRF token em `app/api/*` | Adicionar double-submit cookie ou SameSite=Strict + origin check no handler central de API. |
| 5 | `AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE=true` permite bypass de verificação de email se SMTP falhar. | `server/auth/auth-service.ts` + `.env.example` | Desligar em produção (`false`). Se SMTP cai, usuário deve receber instrução para reenviar verificação, não ser auto-verificado. |

### P1 — Necessário antes de escalar

| # | Risco | Ação |
|---|---|---|
| 6 | Vitest não roda (binding nativo ausente). 31 testes invisíveis ao CI. | `npm ci --include=optional` ou fixar versão do vitest com prebuilt; habilitar em CI. |
| 7 | Sem CI de typecheck/lint/test em PR (`.github/workflows/`). | Adicionar workflow `validate.yml` com `npm run typecheck && npm run lint && npm test`. |
| 8 | Zero migrations versionadas em `prisma/migrations/`. | Rodar `prisma migrate dev --name init` e commitar. A partir daí, só mudar schema via migrate. |
| 9 | Rate-limit de login com TTL fixo (não exponential). | Ajustar `server/security/auth-throttle.ts` para backoff progressivo + lockout após N tentativas. |
| 10 | Cookies de sessão devem ter `secure`, `httpOnly`, `sameSite=lax`. | Auditar `server/auth/session.ts` e `setCurrentSessionCookie`. |
| 11 | Password reset token pode ser reutilizado. | Marcar token como consumido após primeiro uso e validar `expiresAt` na rota de reset. |
| 12 | Admin RBAC não garantido em 100% dos endpoints `app/api/admin/*`. | Auditar cada route.ts em `app/api/admin/` e adicionar `await requireAdminAccess()` no topo. |
| 13 | Sem observabilidade externa (Sentry/NewRelic/Datadog). | Integrar Sentry para errors no server e no client. |
| 14 | Rate-limit e retry contra PNCP. | Envolver chamadas em `server/services/radar/` com `p-retry` ou similar + janela de rate-limit. |
| 15 | Landing com `MockRow` hardcoded (dados falsos). | Marcar seção como "exemplo" ou alimentar com dados reais (últimas oportunidades da base). |

### P2 — Polish antes de escalar

| # | Item | Ação |
|---|---|---|
| 16 | Limite de tamanho de PDF (ex.: 50 MB). | Validar no upload e no pipeline de extração. |
| 17 | Timeout configurável no OCR. | Adicionar `OCR_TIMEOUT_MS` e aplicar em `ocr.ts`. |
| 18 | `.eslintignore` para não varrer `.tmp/`, `node_modules/`, `.next/`. | Criar arquivo e rodar lint em <5s. |
| 19 | Deduplicar libs de PDF: `pdf-parse` + `pdfjs-dist` + `pdf-lib`. | Manter `pdfjs-dist` (extração) e `pdf-lib` (manipulação). Remover `pdf-parse`. |
| 20 | `app/ferramentas/precificacao` e `app/ferramentas/propostas` vazios. | Ou implementar ou esconder do menu até existirem. |
| 21 | 2FA (TOTP) para admin. | Implementar ao menos para contas `ADMIN`. |
| 22 | Multitenancy real (isolamento por CNPJ). | Só quando houver cliente que pague por isso — complexidade alta. |
| 23 | `debug_dom.html`, `urls.txt`, `disputa_*.html`, `minhaconta_login.html`, `api_responses.json` na raiz — artefatos de investigação. | Mover para `docs/research/` ou `.gitignored`. |

---

## 5. Caminho Feliz do Novo Cliente e Onde Quebra Hoje

```
Landing (/) → Clica "Começar"
  → /register → cria conta + FREE_TRIAL (7 dias)
    → email verification (ou auto-verificação se SMTP falhar ⚠️)
      → /onboarding → completa perfil (CNPJ, CNAE)
        → /analyses/new → primeira análise de edital (FUNCIONA)
          → /opportunities → radar PNCP (FUNCIONA)
            → Após 7 dias: trial vence MAS acesso continua ⚠️
              → /pricing → clica "Upgrade para PRO"
                → /api/billing/checkout
                   ❌ QUEBRA aqui: STRIPE_CHECKOUT_ENABLED=false
                   ↓ (quando habilitado em prod)
                → Stripe Checkout externo (FUNCIONA)
                  → pagamento
                    → webhook /api/billing/stripe/webhook (FUNCIONA)
                      → UserSubscription.status atualizado
                        → acesso pleno
```

**Bloqueio real: passo 6 (flag off). Bloqueio silencioso: passo 5 (trial não expira).**

---

## 6. Plano Priorizado para "100% Funcional e Vendável"

### Sprint 1 (dias 1–5) — Destravar venda

1. Rotacionar todas as API keys em uso local. Configurar variáveis em Railway (ou equivalente). Adicionar checker de secrets em pre-commit.
2. Configurar Stripe de produção: ativar `STRIPE_CHECKOUT_ENABLED=true`, criar produtos/preços que batam com `Plan` no schema, testar checkout com Stripe CLI (`stripe trigger checkout.session.completed` e eventos de subscription).
3. Implementar job de expiração de trial (`scripts/expire-trials.ts`) agendado diariamente.
4. Desligar `AUTH_AUTO_VERIFY_ON_EMAIL_FAILURE` em produção. Validar que o fluxo de "não recebi o email" aponta para reenvio.
5. Adicionar middleware de CSRF em rotas mutating.
6. Reenviar password reset que invalida token após uso + valida expiresAt.

**Saída do sprint:** um cliente real consegue se cadastrar, usar o trial, pagar e ter o plano refletido.

### Sprint 2 (dias 6–10) — Robustez

7. Fixar vitest (binding nativo) e adicionar CI no GitHub Actions (typecheck, lint, test em PR e push em main).
8. Criar primeiro migration do Prisma e passar a usar `prisma migrate` em vez de `prisma db push`.
9. Rate-limit progressivo em auth + flags `secure/httpOnly/sameSite` em cookies.
10. Auditar cada endpoint `app/api/admin/*` garantindo `requireAdminAccess`.
11. Integrar Sentry (server + client).
12. `.eslintignore` e remoção de artefatos de investigação da raiz (`debug_dom.html`, `urls.txt`, etc).

**Saída:** segurança mínima de SaaS B2B, CI que detecta regressão.

### Sprint 3 (dias 11–15) — Experiência e polimento

13. Rate-limit/retry/backoff no cliente PNCP.
14. Limite de tamanho de PDF + timeout de OCR configurável.
15. 2FA para contas ADMIN.
16. Atualizar landing para substituir `MockRow` por dados reais (últimas oportunidades).
17. Remover libs de PDF redundantes (`pdf-parse`).
18. Esconder ou implementar `ferramentas/precificacao` e `ferramentas/propostas`.
19. Métrica de SLA da queue de documentos no `/api/health`.

**Saída:** produto que pode escalar e ser demonstrado com confiança.

---

## 7. Pontos Fortes do Projeto (para não ser esquecido)

- Arquitetura limpa, com separação real entre camadas (ingestão, texto, extração estruturada, decisão, IA, UI).
- Regra principal do negócio (sem texto bruto → não existe análise) **implementada com rigor**, com erro tipado e bloqueio explícito.
- Decision Engine determinístico — reduz surface de risco da IA para geração de conteúdo auxiliar, não para a decisão.
- Logger estruturado com redação de secrets, error classes tipadas, health check com dependências.
- Schema Prisma rico (51 modelos), cobre casos-limite como auditoria, integrações, monitoramento.
- Landing, onboarding, pricing, e painel admin são sofisticados — acima da média de MVPs brasileiros.
- Tech debt visível baixíssimo: quase nenhum TODO/FIXME, zero `console.log` espalhado, tipagem consistente.

O projeto é vendável — o que falta é destravar monetização, fechar brechas de segurança óbvias e profissionalizar CI/observabilidade. Não é refatoração, é acabamento.

---

## 8. Próximo Passo Sugerido

Me diga por qual sprint começo. A minha recomendação é o Sprint 1, item por item, nessa ordem — porque sem ele o produto não fatura, e todos os demais itens só importam se houver receita para proteger.
