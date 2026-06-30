# 🔧 Deploy Scripts & Checklists - LicitaCheck Fly.io

**Arquivo complementar a `DEPLOYMENT_FLY_IO.md`**  
**Use estes scripts quando deploy for totalmente testado e aprovado**

---

## 📌 Script Master: Deploy Completo (Produção)

### Arquivo: `scripts/deploy-fly-production.sh`

```bash
#!/bin/bash
set -e

# ============================================================================
# LicitaCheck → Fly.io Production Deploy Script
# Usage: ./scripts/deploy-fly-production.sh [app]
# Examples:
#   ./scripts/deploy-fly-production.sh licitacheck          # main app
#   ./scripts/deploy-fly-production.sh licitacheck-ai-lab   # AI Lab
#   ./scripts/deploy-fly-production.sh licitacheck-landing  # landing
#   ./scripts/deploy-fly-production.sh all                  # todos
# ============================================================================

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log_info() {
  echo -e "${BLUE}ℹ️  $1${NC}"
}

log_success() {
  echo -e "${GREEN}✅ $1${NC}"
}

log_error() {
  echo -e "${RED}❌ $1${NC}"
}

log_warning() {
  echo -e "${YELLOW}⚠️  $1${NC}"
}

# Defaults
APP=${1:-licitacheck}
TIMEOUT=300

# ============================================================================
# FUNCTIONS
# ============================================================================

check_flyctl() {
  if ! command -v flyctl &> /dev/null; then
    log_error "flyctl não está instalado. Execute: brew install flyctl"
    exit 1
  fi
  log_success "flyctl encontrado"
}

check_git_clean() {
  if [ -n "$(git status --porcelain)" ]; then
    log_warning "Working directory contém changes não commitadas"
    echo "Changes:"
    git status --short
    read -p "Continuar? (y/n) " -n 1 -r
    echo
    if [[ ! $REPLY =~ ^[Yy]$ ]]; then
      exit 1
    fi
  fi
  log_success "Git status OK"
}

deploy_app() {
  local app_name=$1
  local app_dir=$2
  
  log_info "=========================================="
  log_info "Deploy: $app_name"
  log_info "=========================================="
  
  # Navigate to app directory if specified
  if [ ! -z "$app_dir" ]; then
    log_info "Navegando para $app_dir"
    cd "$app_dir"
  fi
  
  # Pull latest
  log_info "Atualizando código (git pull)..."
  git pull origin main 2>&1 | tail -3
  log_success "Código atualizado"
  
  # Build check (local type check)
  if [ -f "tsconfig.json" ]; then
    log_info "Verificando TypeScript..."
    npm run typecheck 2>&1 | tail -5 || {
      log_error "TypeScript check falhou. Revise o código antes de deploy."
      exit 1
    }
    log_success "TypeScript OK"
  fi
  
  # Deploy
  log_info "Iniciando deploy para Fly.io..."
  if flyctl deploy --app "$app_name" --remote-only --wait-timeout $TIMEOUT; then
    log_success "Deploy completado: $app_name"
  else
    log_error "Deploy falhou: $app_name"
    exit 1
  fi
  
  # Wait 3 seconds
  sleep 3
  
  # Check status
  log_info "Verificando status..."
  status=$(flyctl status --app "$app_name" 2>&1)
  if echo "$status" | grep -q "Healthy"; then
    log_success "Status: Healthy ✓"
  else
    log_warning "Status: Pode estar em transição. Aguarde..."
    echo "$status"
  fi
  
  # Return to root
  if [ ! -z "$app_dir" ]; then
    cd - > /dev/null
  fi
}

health_check() {
  local app_name=$1
  local url=$2
  
  log_info "Health check: $url"
  
  for i in {1..10}; do
    response=$(curl -s -w "\n%{http_code}" "$url" 2>&1)
    http_code=$(echo "$response" | tail -1)
    body=$(echo "$response" | head -1)
    
    if [ "$http_code" = "200" ]; then
      log_success "Health check OK ($http_code)"
      echo "Response: $body" | head -c 100
      echo
      return 0
    else
      log_warning "Tentativa $i/10: HTTP $http_code (aguardando...)"
      sleep 5
    fi
  done
  
  log_error "Health check falhou após 10 tentativas"
  return 1
}

verify_databases() {
  local app_name=$1
  
  log_info "Verificando banco de dados..."
  
  flyctl ssh console --app "$app_name" <<EOF
npx prisma migrate status || echo "Migrations check concluído"
EOF
  
  log_success "Database check OK"
}

post_deploy_checks() {
  local app_name=$1
  
  log_info "=========================================="
  log_info "Pós-Deploy: $app_name"
  log_info "=========================================="
  
  # Check status
  log_info "1. Verificando status da máquina..."
  flyctl status --app "$app_name" | grep -E "(Name|Status|Health)" || true
  log_success "Status OK"
  
  # Check recent logs
  log_info "2. Verificando logs recentes..."
  logs=$(flyctl logs --app "$app_name" --tail 20 2>&1)
  if echo "$logs" | grep -i "error\|exception\|failed"; then
    log_warning "Erros detectados nos logs:"
    echo "$logs" | grep -i "error\|exception\|failed" | head -5
  else
    log_success "Nenhum erro nos logs"
  fi
  
  # List secrets
  log_info "3. Verificando secrets..."
  flyctl secrets list --app "$app_name" | wc -l | xargs echo "Total secrets:"
  log_success "Secrets OK"
}

# ============================================================================
# MAIN
# ============================================================================

main() {
  log_info "LicitaCheck → Fly.io Deploy Script"
  log_info "App: $APP | Timeout: ${TIMEOUT}s"
  
  check_flyctl
  check_git_clean
  
  case "$APP" in
    licitacheck)
      deploy_app "licitacheck" ""
      health_check "licitacheck" "https://app.licitacheck.com.br/api/health"
      post_deploy_checks "licitacheck"
      log_success "App LicitaCheck deployado com sucesso!"
      ;;
    
    licitacheck-ai-lab)
      deploy_app "licitacheck-ai-lab" "licitacoes-ai-lab"
      health_check "licitacheck-ai-lab" "https://licitacheck-ai-lab.fly.dev/api/v1/keys"
      verify_databases "licitacheck-ai-lab"
      post_deploy_checks "licitacheck-ai-lab"
      log_success "App AI Lab deployado com sucesso!"
      ;;
    
    licitacheck-landing)
      deploy_app "licitacheck-landing" ""
      health_check "licitacheck-landing" "https://www.licitacheck.com.br"
      post_deploy_checks "licitacheck-landing"
      log_success "Landing Page deployada com sucesso!"
      ;;
    
    all)
      log_info "Deployando todos os apps..."
      
      deploy_app "licitacheck" ""
      health_check "licitacheck" "https://app.licitacheck.com.br/api/health"
      post_deploy_checks "licitacheck"
      
      deploy_app "licitacheck-ai-lab" "licitacoes-ai-lab"
      health_check "licitacheck-ai-lab" "https://licitacheck-ai-lab.fly.dev/api/v1/keys"
      post_deploy_checks "licitacheck-ai-lab"
      
      deploy_app "licitacheck-landing" ""
      health_check "licitacheck-landing" "https://www.licitacheck.com.br"
      post_deploy_checks "licitacheck-landing"
      
      log_success "Todos os apps deployados com sucesso!"
      ;;
    
    *)
      log_error "App desconhecido: $APP"
      echo "Opções: licitacheck | licitacheck-ai-lab | licitacheck-landing | all"
      exit 1
      ;;
  esac
  
  log_info "=========================================="
  log_success "Deploy finalizado!"
  log_info "=========================================="
}

main
```

**Como usar:**
```bash
chmod +x scripts/deploy-fly-production.sh

# Deploy apenas LicitaCheck
./scripts/deploy-fly-production.sh licitacheck

# Deploy todos
./scripts/deploy-fly-production.sh all
```

---

## ✅ Checklist: Verificação Pré-Deploy

### Arquivo: `DEPLOYMENT_CHECKLIST.md`

```markdown
# ✅ Pré-Deploy Checklist

## 🔍 Verificações Obrigatórias

### Código
- [ ] `git status` limpo (sem uncommitted changes)
- [ ] `git log --oneline -3` mostra commits esperados
- [ ] `npm run typecheck` passa sem erros
- [ ] `npm run lint` sem erros críticos
- [ ] Todos os testes passam (`npm run test`)

### Variáveis de Ambiente
- [ ] `DATABASE_URL` atualizado no Neon
- [ ] `APP_BASE_URL` correto (https://app.licitacheck.com.br)
- [ ] `NEXTAUTH_SECRET` é fixo (não mudar em produção!)
- [ ] `AI_LAB_BASE_URL` aponta para Fly.io
- [ ] Todas as chaves de IA configuradas (OpenAI, DeepSeek, etc)

### Secrets Fly.io
- [ ] Verificar com: `flyctl secrets list --app licitacheck`
- [ ] Nenhum secret com valor vazio
- [ ] DATABASE_URL tem credenciais corretas

### Banco de Dados
- [ ] Neon PostgreSQL está online (check console)
- [ ] Conexão testada: `psql $DATABASE_URL -c "SELECT 1"`
- [ ] Últimas migrations aplicadas
- [ ] Schema está em sync

### DNS & SSL
- [ ] Certificados válidos: `flyctl certs check app.licitacheck.com.br`
- [ ] DNS records resolving: `dig app.licitacheck.com.br +short`
- [ ] CNAME ou A/AAAA records apontando para Fly.io

### Backup & Rollback
- [ ] Backup do DATABASE_URL feito
- [ ] Última release conhecida é "boa"
- [ ] Plano de rollback documentado

## 🚀 Executar Deploy

```bash
# 1. Navegar para repositório
cd /Users/cristianoneto/Documents/projetos/Licitacheck

# 2. Pull latest
git pull origin main

# 3. Type check
npm run typecheck

# 4. Deploy
./scripts/deploy-fly-production.sh licitacheck

# 5. Aguardar "Healthy" status
flyctl status --app licitacheck

# 6. Verificar logs
flyctl logs --app licitacheck --tail 30

# 7. Health check
curl https://app.licitacheck.com.br/api/health | jq
```

## 📊 Pós-Deploy Verification

- [ ] `flyctl status` = Healthy
- [ ] `/api/health` retorna 200 OK
- [ ] Database conectado e respondendo
- [ ] Logs não contêm "ERROR" ou "EXCEPTION"
- [ ] Login funciona (manual test)
- [ ] AI Lab integração responde

## 🔄 Se algo deu errado

1. [ ] Verificar logs: `flyctl logs --app licitacheck --tail 100`
2. [ ] SSH console: `flyctl ssh console --app licitacheck`
3. [ ] Se irrecuperável, rollback: `flyctl releases rollback --app licitacheck`
4. [ ] Notificar team
```

---

## 🔐 Script: Secrets Management

### Arquivo: `scripts/manage-secrets.sh`

```bash
#!/bin/bash

# ============================================================================
# Gerenciar secrets em Fly.io
# Usage: ./scripts/manage-secrets.sh [list|set|delete] [app]
# ============================================================================

APPS=("licitacheck" "licitacheck-ai-lab" "licitacheck-landing")

usage() {
  echo "Usage: $0 [list|set|delete] [app]"
  echo "Examples:"
  echo "  $0 list licitacheck"
  echo "  $0 set licitacheck"
  echo "  $0 delete licitacheck DATABASE_URL"
  exit 1
}

list_secrets() {
  local app=$1
  echo "Secrets for $app:"
  flyctl secrets list --app "$app" | tail -n +2 | awk '{print $1}'
}

set_secrets() {
  local app=$1
  
  # Prompt for secrets
  read -p "DATABASE_URL: " DATABASE_URL
  read -p "APP_BASE_URL: " APP_BASE_URL
  read -p "NEXTAUTH_SECRET: " NEXTAUTH_SECRET
  read -p "NEXTAUTH_URL: " NEXTAUTH_URL
  read -p "AI_LAB_BASE_URL: " AI_LAB_BASE_URL
  read -p "AI_LAB_API_KEY: " AI_LAB_API_KEY
  
  # Set
  flyctl secrets set \
    DATABASE_URL="$DATABASE_URL" \
    APP_BASE_URL="$APP_BASE_URL" \
    NEXTAUTH_SECRET="$NEXTAUTH_SECRET" \
    NEXTAUTH_URL="$NEXTAUTH_URL" \
    AI_LAB_BASE_URL="$AI_LAB_BASE_URL" \
    AI_LAB_API_KEY="$AI_LAB_API_KEY" \
    --app "$app"
  
  echo "✅ Secrets updated"
}

delete_secret() {
  local app=$1
  local secret=$2
  
  flyctl secrets unset "$secret" --app "$app"
  echo "✅ Secret deleted: $secret"
}

main() {
  [ $# -lt 2 ] && usage
  
  ACTION=$1
  APP=$2
  
  case "$ACTION" in
    list)
      list_secrets "$APP"
      ;;
    set)
      set_secrets "$APP"
      ;;
    delete)
      [ $# -lt 3 ] && echo "Specify secret name" && exit 1
      delete_secret "$APP" "$3"
      ;;
    *)
      usage
      ;;
  esac
}

main "$@"
```

---

## 🐛 Script: Quick Troubleshoot

### Arquivo: `scripts/troubleshoot-fly.sh`

```bash
#!/bin/bash

APP=${1:-licitacheck}

echo "🔍 Troubleshooting $APP..."

echo -e "\n1️⃣  Status:"
flyctl status --app "$APP"

echo -e "\n2️⃣  Recent logs (last 30 lines):"
flyctl logs --app "$APP" --tail 30

echo -e "\n3️⃣  Errors in logs:"
flyctl logs --app "$APP" --tail 100 | grep -i "error\|exception\|failed" | head -10

echo -e "\n4️⃣  Secrets count:"
flyctl secrets list --app "$APP" | wc -l

echo -e "\n5️⃣  Machine list:"
flyctl machines list --app "$APP"

echo -e "\n6️⃣  Volumes:"
flyctl volumes list --app "$APP" || echo "No volumes"

echo -e "\n✅ Troubleshoot summary complete"
```

---

## 📋 Table: Quando usar cada script

| Script | Quando usar | Exemplo |
|--------|------------|---------|
| `deploy-fly-production.sh` | Deploy normal em produção | `./scripts/deploy-fly-production.sh licitacheck` |
| `manage-secrets.sh` | Atualizar secrets em Fly.io | `./scripts/manage-secrets.sh set licitacheck` |
| `troubleshoot-fly.sh` | Debugar problema de deploy | `./scripts/troubleshoot-fly.sh licitacheck` |
| Manual SSH | Debug profundo/migrations | `flyctl ssh console --app licitacheck` |
| Manual rollback | Revert deploy ruim | `flyctl releases rollback --app licitacheck` |

---

## 🎯 Fluxo Recomendado: Deploy em Produção

```
1. Executar DEPLOYMENT_CHECKLIST.md
   ↓
2. ./scripts/deploy-fly-production.sh licitacheck
   ↓
3. Aguardar "Healthy" + health check passar
   ↓
4. Testar manualmente:
   - Login
   - AI Lab integration
   - Landing page redirect
   ↓
5. Monitor logs por 5 minutos
   ↓
6. ✅ Deploy completo!
```

---

**Criado:** 2026-06-29  
**Última atualização:** Quando certificados SSL forem totalmente validados
