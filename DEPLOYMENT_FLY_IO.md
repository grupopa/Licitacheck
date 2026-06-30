# 🚀 Guia de Deploy LicitaCheck → Fly.io

**Versão:** 2.0 | **Data:** 2026-06-29 | **Status:** Migração GCP → Fly.io  
**Para usar com:** Claude Code, OpenCode, ou qualquer agent

---

## 📋 Resumo Executivo

LicitaCheck migrou de Google Cloud Run para Fly.io para reduzir custos de ~R$800/mês para ~R$100-150/mês.

**Apps em Fly.io:**
- `licitacheck` (main) → https://app.licitacheck.com.br
- `licitacheck-ai-lab` (backend IA) → https://licitacheck-ai-lab.fly.dev
- `licitacheck-landing` (landing) → https://www.licitacheck.com.br

**Banco de dados:**
- PostgreSQL (Neon) → `sa-east-1` region
- Connection string em `DATABASE_URL`

---

## 🔐 Pré-requisitos

### 1. Ferramentas instaladas
```bash
# Verify
which flyctl
which git
which node
which npm
which docker  # para build local (opcional)
```

### 2. Autenticação Fly.io
```bash
flyctl auth login
# Salvar token em ~/.flyrc (automático)
```

### 3. Variáveis de ambiente
**Arquivo `.env` ou secrets Fly.io:**

```
# Database
DATABASE_URL=postgresql://neondb_owner:npg_D0L1nRwEcHsN@ep-royal-recipe-acu2s7yz-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require

# App URLs
APP_BASE_URL=https://app.licitacheck.com.br
NEXTAUTH_URL=https://app.licitacheck.com.br
NEXTAUTH_SECRET=<gerar com: openssl rand -base64 32>

# AI Lab
AI_LAB_BASE_URL=https://licitacheck-ai-lab.fly.dev
AI_LAB_API_KEY=<chave privada>

# IA Providers
OPENAI_API_KEY=<chave>
DEEPSEEK_API_KEY=<chave>
GEMINI_API_KEY=<chave>
ANTHROPIC_API_KEY=<chave>

# Email (Brevo)
BREVO_API_KEY=<chave>
BREVO_SENDER_EMAIL=noreply@licitacheck.com.br

# Pagamentos (Asaas)
ASAAS_API_KEY=<chave>
ASAAS_WEBHOOK_SECRET=<chave>

# Admin
ADMIN_EMAIL=admin@licitacheck.com.br
ADMIN_PASSWORD=<hash bcrypt>

# Analytics
POSTHOG_API_KEY=<chave>

# Env
NODE_ENV=production
PORT=3000
```

---

## 🚀 Deploy Step-by-Step

### A. LicitaCheck Main App

#### 1. Preparar código
```bash
cd /Users/cristianoneto/Documents/projetos/Licitacheck

# Verificar status
git status
git log --oneline -5

# Garantir branch main/dev limpa
git checkout main
git pull origin main
```

#### 2. Atualizar secrets
```bash
# Set all secrets (one-liner per secret)
flyctl secrets set \
  DATABASE_URL="postgresql://..." \
  APP_BASE_URL="https://app.licitacheck.com.br" \
  NEXTAUTH_URL="https://app.licitacheck.com.br" \
  NEXTAUTH_SECRET="$(openssl rand -base64 32)" \
  AI_LAB_BASE_URL="https://licitacheck-ai-lab.fly.dev" \
  AI_LAB_API_KEY="<chave>" \
  --app licitacheck

# Verify secrets were set
flyctl secrets list --app licitacheck
```

#### 3. Deploy
```bash
# Opção 1: Remote build (recomendado em CI/CD)
flyctl deploy --app licitacheck --remote-only --wait-timeout 300

# Opção 2: Local build (mais rápido em desenvolvimento)
flyctl deploy --app licitacheck --local-only
```

#### 4. Verificar saúde
```bash
# Check status
flyctl status --app licitacheck

# View logs
flyctl logs --app licitacheck --tail 50

# Test health endpoint
curl https://app.licitacheck.com.br/api/health

# Expected response:
# {"ok":true,"db":"connected","latencyMs":1242}
```

#### 5. Verificar banco de dados
```bash
# SSH into machine
flyctl ssh console --app licitacheck

# Inside container:
npx prisma db push --skip-generate
npx prisma migrate status
exit
```

---

### B. AI Lab Backend

#### 1. Preparar código
```bash
cd licitacoes-ai-lab

git status
git pull origin main
```

#### 2. Atualizar secrets
```bash
flyctl secrets set \
  DATABASE_URL="postgresql://..." \
  OPENAI_API_KEY="<chave>" \
  DEEPSEEK_API_KEY="<chave>" \
  GEMINI_API_KEY="<chave>" \
  ANTHROPIC_API_KEY="<chave>" \
  --app licitacheck-ai-lab

flyctl secrets list --app licitacheck-ai-lab
```

#### 3. Deploy
```bash
flyctl deploy --app licitacheck-ai-lab --remote-only --wait-timeout 300
```

#### 4. Verificar banco de dados
```bash
flyctl ssh console --app licitacheck-ai-lab

# Inside:
npx prisma migrate deploy
npx prisma db push --skip-generate
exit
```

#### 5. Test API
```bash
curl https://licitacheck-ai-lab.fly.dev/api/v1/keys

# Expected: {"keys":[]}
```

---

### C. Landing Page

#### 1. Deploy
```bash
flyctl deploy --app licitacheck-landing --remote-only --wait-timeout 300
```

#### 2. Verificar
```bash
flyctl status --app licitacheck-landing
curl https://www.licitacheck.com.br
# Should show landing page HTML
```

---

## 🔐 SSL Certificates (Cloudflare DNS)

### Status Atual
- `app.licitacheck.com.br` → CNAME to Fly.io
- `www.licitacheck.com.br` → CNAME to Fly.io

### Verificar certificados
```bash
flyctl certs check app.licitacheck.com.br --app licitacheck
flyctl certs check www.licitacheck.com.br --app licitacheck-landing

# Expected: Status = Verified
```

### Se não verificado:

#### 1. Checar DNS records
```bash
# Via Cloudflare API
curl -X GET "https://api.cloudflare.com/client/v4/zones/31486b2eb6e252b26a2a9da3c0363c4b/dns_records" \
  -H "Authorization: Bearer <YOUR_TOKEN>" \
  -H "Content-Type: application/json" | jq '.result[] | {name, type, content}'

# Ou via dig
dig app.licitacheck.com.br +short
dig www.licitacheck.com.br +short
```

#### 2. Adicionar ACME Challenge (se necessário)
```bash
# Get setup instructions
flyctl certs setup app.licitacheck.com.br --app licitacheck

# Adicionar CNAME via Cloudflare API:
curl -X POST "https://api.cloudflare.com/client/v4/zones/31486b2eb6e252b26a2a9da3c0363c4b/dns_records" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "CNAME",
    "name": "_acme-challenge.app",
    "content": "app.licitacheck.com.br.6ne50g3.flydns.net",
    "ttl": 1,
    "proxied": false
  }'

# Aguardar 5-10 min para DNS propagar
sleep 600

# Recheck
flyctl certs check app.licitacheck.com.br --app licitacheck
```

---

## ✅ Checklist de Verificação Pós-Deploy

### 1. Apps Online
```bash
flyctl status --app licitacheck
flyctl status --app licitacheck-ai-lab
flyctl status --app licitacheck-landing

# All should show: "Healthy"
```

### 2. Health Endpoints
```bash
curl -s https://app.licitacheck.com.br/api/health | jq
curl -s https://licitacheck-ai-lab.fly.dev/api/v1/keys | jq
```

### 3. Database Connectivity
```bash
# Test via SSH
flyctl ssh console --app licitacheck
npx prisma db execute --stdin < select 1
exit
```

### 4. HTTPS & Certificates
```bash
# Should return 200 OK with valid cert
curl -I https://app.licitacheck.com.br
curl -I https://www.licitacheck.com.br

# Check cert details
openssl s_client -connect app.licitacheck.com.br:443 -servername app.licitacheck.com.br < /dev/null | openssl x509 -noout -dates
```

### 5. Authentication
```bash
# Test login flow (via browser)
# Visit https://app.licitacheck.com.br/login
# Try login with test account
```

### 6. AI Integration
```bash
# Test AI Lab connection
curl -s https://licitacheck-ai-lab.fly.dev/api/v1/keys | jq

# Should be: {"keys":[]}
```

### 7. Landing Page → App Redirect
```bash
# Visit landing page
curl -L https://www.licitacheck.com.br | grep -i "entrar"
# Click "Entrar" should redirect to /login on app.licitacheck.com.br
```

---

## 🐛 Troubleshooting

### ❌ "Machine didn't start"
```bash
# 1. Check logs
flyctl logs --app licitacheck --tail 100

# 2. Check if migrations failed
flyctl ssh console --app licitacheck
cd /app && npm run prisma:push
exit

# 3. Restart
flyctl machines restart <machine-id> --app licitacheck
```

### ❌ "Database connection refused"
```bash
# 1. Verify DATABASE_URL is set
flyctl secrets list --app licitacheck | grep DATABASE_URL

# 2. Test connection via SSH
flyctl ssh console --app licitacheck
psql $DATABASE_URL -c "SELECT 1"
exit
```

### ❌ "Certificate not verified"
```bash
# 1. Check DNS propagation
nslookup app.licitacheck.com.br 8.8.8.8
dig app.licitacheck.com.br +short @8.8.8.8

# 2. Add ACME challenge CNAME (see SSL section)
# 3. Wait 10 minutes and recheck
flyctl certs check app.licitacheck.com.br --app licitacheck
```

### ❌ "502 Bad Gateway"
```bash
# 1. Check if app is running
flyctl status --app licitacheck

# 2. Check recent logs for errors
flyctl logs --app licitacheck --tail 50

# 3. If stuck, restart
flyctl machines restart <machine-id> --app licitacheck

# 4. Check memory/CPU
flyctl metrics --app licitacheck
```

### ❌ "Startup timeout after 30s"
**Root Cause:** Migrations ou bootstrap levando > 30s

```bash
# Solution 1: Increase boot time
# Edit fly.toml: max_retries (no máximo 5)

# Solution 2: Disable health checks (if temporary)
# Remove [http_service] section from fly.toml

# Solution 3: Pre-run migrations
flyctl ssh console --app licitacheck
npm run prisma:push
exit
```

---

## 📊 Monitoramento & Metrics

### Visualizar métricas
```bash
# CPU/Memory/Network
flyctl metrics --app licitacheck

# Memory usage
flyctl metrics --app licitacheck --measure memory_percent

# Network I/O
flyctl metrics --app licitacheck --measure requests_completed
```

### Logs em tempo real
```bash
# Latest 50 lines
flyctl logs --app licitacheck --tail 50

# Streaming logs
flyctl logs --app licitacheck -f

# Filter by level
flyctl logs --app licitacheck --level=error
```

### Alertas PostHog
```bash
# Check analytics dashboard:
# https://posthog.com/organizations/XXX/project/YYY/dashboard
```

---

## 🔄 Rollback

Se deploy quebrou produção:

### 1. Identificar última boa release
```bash
flyctl releases --app licitacheck
# Procurar por "Deployed" status
```

### 2. Rollback
```bash
flyctl releases rollback --app licitacheck
# Confirmar em prompt
```

### 3. Verificar
```bash
flyctl status --app licitacheck
curl https://app.licitacheck.com.br/api/health
```

---

## 🧹 Cleanup (Opcional)

### Remover apps antigos do GCP
```bash
# Listar serviços GCP antigos
gcloud run services list

# Deletar serviço
gcloud run services delete licitacheck-web --region=southamerica-east1

# Confirmação necessária
```

### Limpar volumes antigos Fly.io
```bash
# Listar volumes
flyctl volumes list --app licitacheck

# Deletar se não usado
flyctl volumes destroy vol_xxx --app licitacheck
```

---

## 📝 Referências Rápidas

### URLs importantes
- **App:** https://app.licitacheck.com.br
- **Landing:** https://www.licitacheck.com.br
- **AI Lab API:** https://licitacheck-ai-lab.fly.dev
- **Fly.io Dashboard:** https://fly.io/apps
- **Neon DB Console:** https://console.neon.tech
- **Cloudflare DNS:** https://dash.cloudflare.com

### Arquivos de configuração
- `fly.toml` → LicitaCheck main app
- `fly-landing.toml` → Landing page
- `licitacoes-ai-lab/fly.toml` → AI Lab
- `scripts/cloud-run-start.mjs` → Startup script
- `prisma/schema.prisma` → DB schema

### Comandos essenciais
```bash
# Status geral
flyctl status --app licitacheck

# Logs
flyctl logs --app licitacheck --tail 50

# SSH console
flyctl ssh console --app licitacheck

# Restart
flyctl machines restart <machine-id> --app licitacheck

# Atualizar secrets
flyctl secrets set KEY=value --app licitacheck

# Deploy
flyctl deploy --app licitacheck --remote-only
```

---

## ⚠️ Cuidados Importantes

1. **Nunca fazer commit de `.env`** → Use `flyctl secrets` em produção
2. **Backup do DATABASE_URL** → Salvar em local seguro antes de deletar
3. **NEXTAUTH_SECRET deve ser fixo** → Se mudar, todos os sessions expiram
4. **Aguardar DNS propagação** → 5-15 minutos entre mudanças de DNS
5. **Revisar logs pós-deploy** → Sempre verificar se teve erro durante bootstrap
6. **Test em staging primeiro** → Se possível, deploy em dev antes de prod

---

## 🎯 Resumo Final

**Deploy correto = Seguir na ordem:**

1. ✅ Preparar código (git status, git pull)
2. ✅ Atualizar secrets (flyctl secrets set)
3. ✅ Deploy (flyctl deploy --remote-only)
4. ✅ Esperar "Green" status
5. ✅ Verificar health endpoint
6. ✅ Verificar logs para erros
7. ✅ Testar funcionalidades principais

**Se der erro:**
- ❌ Não fazer rollback imediatamente
- ✅ Verificar logs (`flyctl logs --tail 100`)
- ✅ SSH console para debugar (`flyctl ssh console`)
- ✅ Se impossível reparar, aí sim fazer rollback

---

**Última atualização:** 2026-06-29  
**Próxima revisão:** Quando certificados SSL forem totalmente validados
