# ARCHITECTURE.md — LicitaCheck Core V2

> **Status**: Ratificado
> **Data**: 2026-07-31
> **Autoridade**: Este documento é a Constituição do projeto. Nenhuma decisão técnica pode contradizê-lo sem revisão formal.

---

## 1. Visão Geral

LicitaCheck é um SaaS brasileiro para análise e gestão de licitações públicas. O sistema ajuda empresas a encontrar editais, analisar documentos, calcular preços, tomar decisões e preparar propostas.

O frontend (Next.js App Router) está em bom estado e será preservado. O backend evoluiu em três camadas paralelas (`lib/`, `src/`, `server/`) e precisa ser consolidado em **uma única árvore server-side: `server/`**.

**Objetivo**: transformar o projeto atual em uma arquitetura única, modular, previsível e preparada para os próximos 5 anos.

---

## 2. Stack

- **Runtime**: Node.js 20+
- **Framework**: Next.js 16 (App Router)
- **Banco**: PostgreSQL + Prisma Client
- **UI**: React 19 + Tailwind CSS + shadcn/ui
- **IA**: AI Lab (API própria) + DeepSeek + Google Gemini + Groq + Ollama
- **Email**: Nodemailer + Brevo
- **Pagamentos**: Asaas
- **Cache/Filas**: Upstash Redis + LRU in-memory
- **Workflows**: Restate
- **Monitoramento**: IMAP + Puppeteer (WhatsApp/cloud sessions)

---

## 3. Fluxo da Aplicação

```
Frontend (Next.js App Router)
         │
         ▼
API Routes (app/api/) — thin controllers
         │
         ▼
Services (server/<módulo>/<fluxo>.service.ts) — lógica de negócio
         │
         ▼
Repositories (server/<módulo>/<fluxo>.repository.ts) — acesso a dados
         │
         ▼
Prisma Client (server/infra/database/prisma.ts)
         │
         ▼
PostgreSQL
```

### Fluxos principais

1. **Autenticação**: Login → sessão JWT em cookie → middleware proxy.ts valida → rotas autenticadas
2. **Radar**: PNCP/portais estaduais → sync incremental → normalização → indexação PGVector → busca semântica → personalização → email digest
3. **Análise**: Upload PDF → extração texto (pdfjs/poppler/OCR) → classificação documento → extração requisitos → decision engine → relatório AI Lab
4. **Proposta**: Perfil empresa → itens da licitação → cálculo preço → geração PDF (pdf-lib) → download
5. **Billing**: Plano → checkout Asaas → webhook aprovação → assinatura ativa → controle de acesso
6. **Monitoramento**: Conexões IMAP/API/session → detecção CNPJ/keywords → eventos → alertas WhatsApp/email/in-app

---

## 4. Mapa de Módulos

```
server/
├── auth/                    # Autenticação: sessão, OAuth, MFA, password reset
├── users/                   # Perfil, business profile, preferências
├── companies/               # Company check, certidões, CNPJ
├── radar/
│   ├── search/              # Busca PNCP/portais, filtros, cache
│   ├── enrichment/          # Portal enrichment, AI Lab proxy
│   ├── scoring/             # Scoring engine CONSOLIDADA (única)
│   ├── personalization/     # Preferências, personalização
│   ├── email/               # Digest, delivery
│   ├── sync/                # PNCP sync, incremental, full
│   ├── gazette/             # DOU, DOE, Querido Diário
│   ├── tenders/             # Connectors estaduais (migrado de src/tenders)
│   └── price-intelligence/  # Preços históricos
├── analysis/
│   ├── creation/            # Criação, intake
│   ├── document-ingestion/  # Upload, PDF, classificação
│   ├── requirements/        # Extração, matching
│   ├── decision/            # Decision engine, deal breakers
│   ├── snapshot/            # Report generation
│   └── chat/                # Chat com análise
├── ai/                      # AI gateway, providers, cache
├── pricing/                 # Precificação
├── proposals/               # Propostas + PDF
├── compliance/              # Compliance engine, certidões
├── billing/                 # Planos, assinaturas, pagamentos
├── notifications/           # Email, WhatsApp, in-app
├── monitoring/              # Monitoramento V2 (migrado de src/modules)
├── admin/                   # Admin panel, audit
├── api-keys/                # API keys (consolidado)
├── integrations/            # Integrações externas
├── shared/                  # Utilitários server-only
├── infra/                   # Infraestrutura (db, cache, queues, storage)
├── config/                  # Env, integrações
├── security/                # Rate limit, throttle, CSP
├── logging/                 # Logger, tracing
├── errors/                  # AppError
├── http/                    # API response, route cache
└── lib/                     # Utilitários server-only (pequeno)
```

---
## 5. Regras de Dependência

```
Route → Service → Repository → Prisma
```

- **Route** nunca importa Prisma diretamente
- **Route** nunca contém lógica de negócio
- **Service** nunca importa Next.js
- **Repository** nunca contém lógica de negócio
- **Domain** nunca conhece Prisma, HTTP, Redis, Queue, Filesystem
- **Infraestrutura** depende de domínio, nunca o contrário

### Dependência entre módulos

- `auth/` → não depende de nenhum módulo de negócio
- `shared/` → não depende de nenhum módulo
- `radar/` → depende de `shared/`, `infra/`, `config/`
- `analysis/` → depende de `shared/`, `infra/`, `ai/`, `radar/`
- `proposals/` → depende de `analysis/`, `companies/`
- `billing/` → depende de `users/`, `infra/`
- `notifications/` → depende de `infra/`, `config/`
- `monitoring/` → depende de `notifications/`, `shared/`
- `admin/` → depende de todos (nunca é importado por módulos de negócio)

---

## 6. Camadas

### 6.1 Presentation (API Routes)

**Localização**: `app/api/**/route.ts`

- Autenticar requisição
- Validar input (Zod schemas)
- Delegar para service
- Formatar resposta
- Tratar erros

**Proibido**: lógica de negócio, queries Prisma, transformação complexa.

### 6.2 Service Layer

**Localização**: `server/<módulo>/<fluxo>.service.ts`

- Orquestrar operações de negócio
- Invocar repositories
- Aplicar regras de negócio
- Garantir transações
- Emitir eventos

**Limites**: máximo 300 linhas. Máximo 500 com justificativa.

### 6.3 Repository Layer

**Localização**: `server/<módulo>/<fluxo>.repository.ts`

- Acesso a dados via Prisma
- Encapsular queries
- Tipar results

**Proibido**: regras de negócio, chamadas HTTP.

### 6.4 Domain Layer

**Localização**: `server/<módulo>/domain/`

- Regras puras (sem I/O)
- Tipos de domínio
- Constantes de negócio
- Validações puras

**Proibido**: import Prisma, HTTP, Next.js, Redis, filesystem.

### 6.5 Infrastructure

**Localização**: `server/infra/`

- Prisma client
- Cache (Redis/LRU)
- Filas (Restate)
- Storage (filesystem)
- Email providers

---

## 7. Responsabilidades

| Responsabilidade | Dono | Proibido para |
|---|---|---|
| Sessão/Auth | `server/auth/` | Qualquer outro módulo |
| Scoring | `server/radar/scoring/` | Qualquer outro módulo |
| Análise de editais | `server/analysis/` | Qualquer outro módulo |
| Geração PDF | `server/proposals/pdf/` | `analysis/`, `radar/` |
| Notificações | `server/notifications/` | `radar/` (diretamente) |
| Payment webhooks | `server/billing/` | Qualquer outro módulo |
| Upload security | `server/infra/storage/` | Qualquer outro módulo |
| Rate limit | `server/security/` | Qualquer outro módulo |
| AI gateway | `server/ai/` | Qualquer outro módulo |

---

## 8. Padrões Obrigatórios

### 8.1 Nomeação

- **Service**: `<fluxo>.service.ts`
- **Repository**: `<fluxo>.repository.ts`
- **Schema/Validator**: `<fluxo>.schema.ts`
- **Types**: `<fluxo>.types.ts`
- **Domain**: `<nome>.ts` dentro de `domain/`
- **Testes**: `*.test.ts` em `tests/` ou junto ao módulo

### 8.2 Exportação

- Cada módulo tem `index.ts` que re-exporta a API pública
- Nunca exportar internals

### 8.3 Erros

- Usar `AppError` com código descritivo
- Mensagem em PT-BR, código em inglês

### 8.4 Validação

- Zod schemas junto ao módulo
- Validação na Route (input) + no Service (regras de negócio)

### 8.5 Logging

- `logger.child({ scope: "módulo-fluxo" })`
- Nunca logar secrets, tokens, senhas

### 8.6 Cache

- TTL explícito, chave versionada

---

## 9. Convenções

1. **Import paths**: `@/server/...`, `@/lib/...`, `@/components/...`
2. **Nunca importar `@/src/`** — módulo em extinção
3. **Nunca importar `@/lib/` em server/ para lógica de negócio** — apenas shared puro
4. **Arquivos > 500 linhas** = suspeito. Dividir.
5. **Service > 300 linhas** = revisar. Dividir.
6. **Route > 50 linhas** = incorreta. Dividir.
7. **Componente > 1.000 linhas** = suspeito. Extrair.
8. **Nenhum TODO/FIXME** no código.
9. **Nenhuma duplicação** — se existir, é bug arquitetural.
10. **Todo código novo server-side vive em `server/`**.

---

## 10. Checklist de Pull Request

- [ ] Typecheck passa
- [ ] Lint passa
- [ ] Testes passam
- [ ] Build passa
- [ ] Nenhum arquivo > 500 linhas criado
- [ ] Nenhuma rota > 50 linhas
- [ ] Nenhuma duplicação introduzida
- [ ] Nenhum import de `@/src/` novo
- [ ] Código antigo removido (se migração)
- [ ] Testes do módulo atualizados

---

## 11. Critérios de Aceite

Um módulo está **MIGRADO** quando:

- [ ] Todo o código vive em `server/`
- [ ] Código antigo em `lib/`/`src/` removido
- [ ] Nenhuma duplicação ativa
- [ ] Testes unitários passam
- [ ] Testes de integração passam
- [ ] Build completo passa
- [ ] Nenhum import órfão
- [ ] Nenhum dead code

---

## 12. Política de Migração

### Regras

1. **Um módulo por vez**
2. **Mover, não copiar** — código antigo removido após validação
3. **Nunca manter duas implementações**
4. **Testes primeiro** — módulo não migra sem testes
5. **Rollback** — cada migration tem plano de rollback
6. **PR pequeno** — máximo ~500 linhas de diff

### Sequência oficial

1. Shared utilities
2. Scoring engine (consolidação)
3. Validators (split por domínio)
4. Bidding identity
5. Radar (rotas → services + tenders)
6. Analysis (god object split)
7. AI Lab report (consolidação)
8. Monitoring V2
9. Proposals (PDF split)
10. Billing / Notifications / Admin
11. Cleanup final

---

## 13. Anti-Padrões Proibidos

- God objects (services > 1.000 linhas)
- Rotas com lógica de negócio
- Duas implementações da mesma responsabilidade
- Imports circulares
- Singleton desnecessário
- Services que conhecem HTTP
- Repositories com regra de negócio
- Domain que importa Prisma
- Código morto comentado
- TODOs/FIXMEs
- Código legado "caso precise um dia"

---

## 14. Zero Tech Debt Policy

- Todo código legado tem destino: **MIGRAR** ou **REMOVER**
- Nunca "deixar para depois"
- Se um arquivo não é importado por ninguém → candidato a remoção
- Se dois arquivos fazem a mesma coisa → um é removido
- Toda mudança deixa o sistema **menor**, **mais simples**, **menos acoplado**

---

## 15. Definição de Pronto

O LicitaCheck Core V2 está pronto quando:

- [ ] `lib/` contém apenas shared puro (format, cnpj, constants, utils)
- [ ] `src/` não existe mais
- [ ] Todo backend vive em `server/`
- [ ] Uma única scoring engine
- [ ] Nenhum service > 300 linhas
- [ ] Nenhuma rota > 50 linhas
- [ ] Zero duplicação
- [ ] Zero dead code
- [ ] Todos os módulos com testes
- [ ] `npm run validate` passa

---

**Fim da Constituição.**
