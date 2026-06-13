# LicitaCheck

Sistema SaaS brasileiro para análise e gestão de licitações públicas.

Ajuda empresas a encontrar editais, analisar documentos, calcular preços, tomar decisões e preparar propostas com confiança.

---

## Funcionalidades

### 🔍 Radar de Oportunidades
- Busca em múltiplas fontes (PNCP, ComprasGov, licitanet)
- Score de aderência com explicabilidade
- Alertas por e-mail e WhatsApp
- Filtros por UF, modalidade, valor, palavras-chave

### 📊 Análise de Editais
- Extração automática de requisitos
- Análise de habilitação
- Identificação de riscos e exigências especiais
- Comparação com perfil da empresa
- Decisão: participar, com atenção, ou não participar

### 💰 Precificação
- Consulta de preços de mercado
- Cálculo de custos e margens
- Simulação de lances
- Sugestões de preço por item

### 📋 Propostas
- Geração de propostas comerciais
- Modelos personalizáveis
- Validação de documentos obrigatórios
- Kit de participação para envio

### 📈 Pipeline e Gestão
- Kanban de oportunidades
- Acompanhamento de prazos
- Monitoramento de portais
- Relatórios e dashboards

### 🔗 Integrações
- PNCP (Portal Nacional de Compras Públicas)
- ComprasGov
- CEIS/CNEP (Portal da Transparência)
- WhatsApp (alertas)
- E-mail (Brevo)
- Pagamentos (Asaas)

---

## Stack

| Tecnologia | Uso |
|------------|-----|
| Next.js 16 | Framework |
| React 19 | UI |
| TypeScript | Linguagem |
| Prisma | ORM |
| PostgreSQL | Banco de dados |
| Tailwind CSS | Estilização |
| shadcn/ui | Componentes |
| AI Lab | Análise de editais |
| DeepSeek | IA |
| PostHog | Analytics |
| Google Cloud | Infraestrutura |

---

## Começando

### Pré-requisitos

- Node.js 20+
- PostgreSQL
- npm ou yarn

### Instalação

```bash
# Clonar repositório
git clone https://github.com/sua-org/licitacheck.git
cd licitacheck

# Instalar dependências
npm install

# Criar arquivo de ambiente
cp .env.example .env

# Configurar banco
npm run prisma:push
npm run prisma:seed

# Iniciar desenvolvimento
npm run dev
```

### Variáveis de Ambiente

```env
# Banco de dados
DATABASE_URL=postgresql://user:pass@localhost:5432/licitacheck

# App
NEXT_PUBLIC_APP_URL=http://localhost:3000
APP_BASE_URL=http://localhost:3000

# IA (opcional)
AI_ANALYSIS_ENABLED=true
AI_LAB_API_KEY=sua_chave

# E-mail
EMAIL_DELIVERY_MODE=brevo_api
BREVO_API_KEY=sua_chave

# Pagamentos
BILLING_PROVIDER=asaas
ASAAS_API_KEY=sua_chave
```

---

## Scripts

```bash
# Desenvolvimento
npm run dev              # Iniciar servidor dev
npm run dev:turbo        # Com Turbopack

# Build e validação
npm run build            # Build de produção
npm run validate         # typecheck + lint + test + build
npm run typecheck        # Verificação de tipos
npm run lint             # Linting

# Banco de dados
npm run prisma:push      # Aplicar schema
npm run prisma:seed      # Popular com dados de demo
npm run prisma:generate  # Gerar cliente

# Deploy
./scripts/deploy-v2.sh staging   # Homologação
./scripts/deploy-v2.sh production # Produção
```

---

## Deploy no Google Cloud

```bash
# Deploy completo (build + push + Cloud Run)
./scripts/deploy-v2.sh production
```

O deploy cria dois serviços:
- **licitacheck-web**: Aplicação principal
- **licitacheck-worker**: Jobs em background

---

## Arquitetura

```
┌─────────────────────────────────────────────────────────┐
│                      Cliente (Next.js)                   │
│   Páginas │ API Routes │ Componentes │ Hooks            │
└────────────────────────┬────────────────────────────────┘
                         │
┌────────────────────────▼────────────────────────────────┐
│                    Servidor (Node.js)                    │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────┐  │
│  │ Scoring  │ │  Rules   │ │ Webhooks │ │    Kit     │  │
│  │  Engine  │ │  Engine  │ │ Manager  │ │  Generator │  │
│  └──────────┘ └──────────┘ └──────────┘ └────────────┘  │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌────────────┐  │
│  │  Radar   │ │ Analysis │ │ Pricing  │ │  Proposal  │  │
│  │ Service  │ │ Service  │ │ Service  │ │  Service   │  │
│  └──────────┘ └──────────┘ └──────────┘ └────────────┘  │
└────────────────────────┬────────────────────────────────┘
                         │
┌────────────────────────▼────────────────────────────────┐
│                       Dados                              │
│  PostgreSQL │ Redis (cache) │ GCS (arquivos)            │
└─────────────────────────────────────────────────────────┘
```

---

## Modelos de Dados

Principais entidades:

- **User** — Usuários e autenticação
- **Analysis** — Análises de editais
- **Proposal** — Propostas comerciais
- **RadarOpportunityIndex** — Oportunidades do radar
- **EditalItem** — Itens do edital
- **PriceReference** — Referências de preço
- **MonitoringConnection** — Conexões de monitoramento

---

## API Routes

| Categoria | Prefixo | Descrição |
|-----------|---------|-----------|
| Auth | `/api/auth/` | Login, registro, recuperação |
| Radar | `/api/radar/` | Busca de oportunidades |
| Opportunities | `/api/opportunities/` | Pipeline e propostas |
| AI Lab | `/api/ai-lab/` | Análise com IA |
| Billing | `/api/billing/` | Pagamentos |
| Admin | `/api/admin/` | Painel administrativo |
| Monitoring | `/api/monitoring/` | Monitoramento |

---

## Contribuindo

1. Fork o repositório
2. Crie uma branch (`git checkout -b feature/xyz`)
3. Commit suas mudanças (`git commit -m 'Add feature'`)
4. Push para a branch (`git push origin feature/xyz`)
5. Abra um Pull Request

---

## Licença

Proprietary — Todos os direitos reservados.

---

## Contato

- **Site**: https://licitacheck.com.br
- **Suporte**: suporte@licitacheck.com.br