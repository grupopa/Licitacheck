# CLAUDE.md — LicitaCheck v2.0

## Projeto

**LicitaCheck** é um SaaS brasileiro para análise e gestão de licitações públicas.

O sistema ajuda empresas a encontrar editais, analisar documentos, calcular preços, tomar decisões e preparar propostas com confiança.

---

## Regra Principal

Antes de criar algo novo, procure se já existe algo parecido no projeto.

Não duplique módulos, engines, serviços ou componentes.

Quando houver duas implementações para a mesma função, consolide em uma única solução limpa.

---

## Stack

- **Runtime**: Node.js 20+
- **Framework**: Next.js 16 (App Router)
- **Banco**: PostgreSQL + Prisma
- **UI**: React 19 + Tailwind CSS + shadcn/ui
- **IA**: AI Lab (API própria) + DeepSeek
- **E-mail**: Brevo
- **Pagamentos**: Asaas
- **Deploy**: Fly.io (região gru / São Paulo)
- **Banco**: Neon (PostgreSQL, sa-east-1)
- **Cache/Filas**: Upstash (Redis, sa-east-1)
- **Crons**: cron-job.org (externo)

---

## Estrutura do Projeto

```
LicitaCheck/
├── app/                    # Next.js App Router (páginas + API routes)
│   ├── api/               # API routes
│   │   ├── auth/          # Autenticação
│   │   ├── radar/         # Radar de oportunidades
│   │   ├── opportunities/ # Pipeline e propostas
│   │   ├── ai-lab/        # Análise com IA
│   │   ├── admin/         # Painel admin
│   │   ├── billing/       # Pagamentos
│   │   ├── monitoring/    # Monitoramento
│   │   └── ...
│   └── [páginas]          # Páginas públicas e autenticadas
│
├── components/            # Componentes React
│   ├── ui/               # shadcn/ui base
│   ├── opportunities/    # Pipeline e bidding
│   ├── dashboard/        # Dashboards
│   ├── monitoring/       # Monitoramento
│   └── ...
│
├── lib/                   # Utilitários client-side
│   ├── analytics/        # PostHog events
│   ├── format.ts         # Formatação
│   └── ...
│
├── server/                # Lógica server-side
│   ├── services/         # Serviços de negócio
│   │   ├── scoring/      # Scoring Engine (v2)
│   │   ├── rules/        # Rules Engine (v2)
│   │   ├── webhooks/     # Webhook Manager (v2)
│   │   ├── kit/          # Kit Generator (v2)
│   │   ├── radar/        # Radar e busca
│   │   ├── analysis/     # Análise de editais
│   │   ├── pricing/      # Precificação
│   │   ├── proposal/     # Propostas
│   │   ├── compliance/   # Compliance
│   │   └── ...
│   ├── integrations/     # Integrações externas
│   │   └── ai-lab/       # Cliente AI Lab (GCP Cloud Run)
│   ├── auth/             # Autenticação
│   ├── config/           # Configurações
│   ├── security/         # Segurança
│   └── ...
│
├── src/                   # Módulos organizacionais
│   └── modules/
│       └── monitoring-v2/ # Sistema de monitoramento V2
│
├── prisma/
│   └── schema.prisma     # Schema do banco
│
└── scripts/              # Scripts de manutenção
```

---

## Módulos Principais (v2.0)

### 1. Scoring Engine (`server/services/scoring/`)
- Score 0-10 para oportunidades
- Explicabilidade: top 3 fatores que influenciaram
- Cache Redis (placeholder)
- Histórico no banco para audit trail
- Fallback determinístico quando ML indisponível

### 2. Rules Engine (`server/services/rules/`)
- Badge urgente (48h antes do encerramento)
- Auto-limpeza da agenda
- Monitoramento visível só para quem decidiu participar
- Notificações críticas de prazo
- Log de auditoria

### 3. Webhook Manager (`server/services/webhooks/`)
- Webhooks outbound para Zapier/Make
- Assinatura HMAC-SHA256
- Retries exponenciais (max 3)
- Dashboard de sucesso/falha
- Logs no banco

### 4. Kit Generator (`server/services/kit/`)
- Checklist de documentos obrigatórios
- Validação de vencimento
- Manifesto JSON com checksum
- ZIP para download
- Auditoria completa

### 5. Analytics (`lib/analytics/`)
- PostHog para telemetria (com GDPR)
- Eventos: score_viewed, filter_applied, action_taken, decision_made
- Segment para data pipeline

---

## Padrões de Código

### Arquitetura de Serviços

```typescript
// server/services/exemplo/exemplo-types.ts
export interface ExemploInput { ... }
export interface ExemploResult { ... }

// server/services/exemplo/exemplo-service.ts
export async function fazerExemplo(input: ExemploInput): Promise<ExemploResult> {
  // lógica
}

// server/services/exemplo/index.ts
export * from "./exemplo-types";
export * from "./exemplo-service";
```

### API Routes

```typescript
// app/api/recurso/route.ts
import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { fazerExemplo } from "@/server/services/exemplo";

export async function POST(request: Request) {
  const user = await requireCurrentUser();
  const body = await request.json();
  const result = await fazerExemplo(body);
  return NextResponse.json(result);
}
```

### Componentes React

```typescript
// components/exemplo/exemplo-card.tsx
"use client";

interface ExemploCardProps {
  titulo: string;
  onAction: () => void;
}

export function ExemploCard({ titulo, onAction }: ExemploCardProps) {
  return (
    <Card>
      <CardHeader>{titulo}</CardHeader>
      <CardFooter>
        <Button onClick={onAction}>Ação</Button>
      </CardFooter>
    </Card>
  );
}
```

---

## Regras de Negócio

### Decisões de Análise

Toda análise deve terminar com decisão clara:

- **PARTICIPAR** — objeto compatível, risco documental normal
- **PARTICIPAR COM ATENÇÃO** — prazo curto ou exigência específica
- **NÃO PARTICIPAR** — exigência incompatível com perfil
- **PEDIR ESCLARECIMENTO** — informação ausente no edital
- **IMPUGNAR** — especificação indica direcionamento

### Scoring

Score de 0-10 baseado em:
- Taxa de sucesso no órgão (histórico)
- Fit tecnológico com objeto
- Fit setorial (CNAE)
- Prazo disponível
- Complexidade do edital
- Risco político do órgão

### Requisitos de Habilitação

**Comuns** (sempre pedir):
- CNPJ, contrato social
- Certidões federal, estadual, municipal
- FGTS, trabalhista
- Falência/concordata

**Especiais** (destacar):
- CREA/CAU, alvará sanitário
- Atestado técnico com quantitativo
- Certificação ISO
- Carta do fabricante
- Vistoria técnica

---

## Performance

Meta: resposta em até 30 segundos para análise inicial.

Estratégia:
1. Usar metadados do PNCP primeiro
2. Baixar anexos em paralelo
3. Extrair texto em background
4. Análise incremental conforme dados chegam

---

## Segurança

Nunca expor em logs ou respostas:
- chaves de API
- tokens
- senhas
- credenciais
- `.env`

Sempre usar timing-safe comparison para secrets.

---

## Deploy (Fly.io)

```bash
# Deploy completo
./scripts/deploy-fly.sh

# Apenas build
npm run build

# Health check
curl https://app.licitacheck.com.br/api/health

# Logs
flyctl logs --app licitacheck

# Status
flyctl status --app licitacheck
```

### Infraestrutura:
- **App principal**: `licitacheck` (2 vCPUs, 2GB RAM, região gru)
- **Landing**: `licitacheck-landing` (1 vCPU, 512MB RAM, região gru)
- **Volume**: 5GB para Baileys/WhatsApp + uploads (`/data`)
- **Background jobs**: rodam no mesmo processo web (`RUN_BACKGROUND_JOBS_IN_WEB=true`)
- **Crons externos**: configurados em `scripts/setup-fly-crons.sh` via cron-job.org

### Variáveis obrigatórias (secrets):
- `DATABASE_URL` (Neon PostgreSQL)
- `REDIS_URL` (Upstash)
- `NEXT_PUBLIC_APP_URL`
- `AI_LAB_API_KEY` / `AI_LAB_ADMIN_KEY`
- `AI_LAB_BASE_URL` (Fly.io: `https://licitacheck-ai-lab.fly.dev`)
- `BREVO_API_KEY`
- `ASAAS_API_KEY`
- `AUTH_SECRET` / `NEXTAUTH_SECRET`
- `CRON_SECRET` / `MONITORING_SECRET_KEY`

---

## Workflow Git

```
main (produção) ← dev (homologação) ← feature/xyz
```

1. Criar branch de feature
2. Desenvolver e testar localmente
3. Mergear em dev
4. Testar em produção (após deploy)
5. Mergear em main para produção

---

## Comandos Úteis

```bash
# Setup local
npm install
cp .env.example .env
npm run prisma:push
npm run prisma:seed

# Desenvolvimento
npm run dev

# Validação
npm run validate  # typecheck + lint + test + build

# Deploy
./scripts/deploy-fly.sh
```

---

## Problemas Conhecidos

- Análise lenta em PDFs grandes (>50 páginas)
- Datas de sessão podem variar entre PNCP e edital
- PDF.js worker pode falhar em serverless
- OCR pode precisar de revisão manual

---

## Referências

- [PostHog](https://posthog.com) — Analytics
- [AI Lab](https://ai-lab.run.app) — Análise de editais
- [PNCP](https://pncp.gov.br) — Portal Nacional de Compras Públicas
- [Asaas](https://asaas.com) — Pagamentos
- [Brevo](https://brevo.com) — E-mail marketing