#!/usr/bin/env bash
# =============================================================================
# LicitaCheck — Deploy Completo para Fly.io
# =============================================================================
# Execute este script NO SEU TERMINAL (não funciona via Claude Code
# devido a restrições de sandbox do macOS)
#
# Pré-requisitos:
#   1. brew install flyctl
#   2. flyctl auth login
#   3. docker (para build local se preferir)
# =============================================================================

set -euo pipefail

APP_NAME="licitacheck"
REGION="gru"
REGISTRY="registry.fly.io"

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log() { echo -e "${GREEN}[DEPLOY]${NC} $1"; }
warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
error() { echo -e "${RED}[ERROR]${NC} $1"; exit 1; }

echo ""
echo "======================================================"
echo "  LicitaCheck — Deploy Fly.io ($REGION)"
echo "======================================================"
echo ""

# ---------------------------------------------------------------------------
# VERIFICAÇÕES
# ---------------------------------------------------------------------------
log "Verificando flyctl..."
flyctl --version || error "flyctl não instalado. Execute: brew install flyctl"

log "Verificando autenticação..."
flyctl auth whoami || error "Não autenticado. Execute: flyctl auth login"

# ---------------------------------------------------------------------------
# PASSO 1 — Criar app (apenas primeira vez)
# ---------------------------------------------------------------------------
log "[1/7] Verificando app '$APP_NAME'..."
if flyctl apps list | grep -q " $APP_NAME "; then
  warn "App já existe. Pulando criação."
else
  log "Criando app '$APP_NAME' na região $REGION..."
  flyctl apps create "$APP_NAME" --region "$REGION"
fi

# ---------------------------------------------------------------------------
# PASSO 2 — Criar volume (apenas primeira vez)
# ---------------------------------------------------------------------------
log "[2/7] Verificando volume persistente..."
if flyctl volumes list --app "$APP_NAME" 2>/dev/null | grep -q "licitacheck_data"; then
  warn "Volume já existe. Pulando criação."
else
  log "Criando volume licitacheck_data (5GB)..."
  flyctl volumes create licitacheck_data \
    --app "$APP_NAME" \
    --region "$REGION" \
    --size 5
fi

# ---------------------------------------------------------------------------
# PASSO 3 — Build e push Docker (com cache)
# ---------------------------------------------------------------------------
log "[3/7] Buildando imagem Docker..."
docker build \
  --platform linux/amd64 \
  --tag "$REGISTRY/$APP_NAME:latest" \
  --cache-from "$REGISTRY/$APP_NAME:latest" \
  . || error "Docker build falhou"

log "Pushando imagem para registry..."
docker push "$REGISTRY/$APP_NAME:latest" || error "Push falhou"

# ---------------------------------------------------------------------------
# PASSO 4 — Deploy
# ---------------------------------------------------------------------------
log "[4/7] Fazendo deploy..."
flyctl deploy \
  --app "$APP_NAME" \
  --image "$REGISTRY/$APP_NAME:latest" \
  --remote-only \
  --wait-timeout 300

# ---------------------------------------------------------------------------
# PASSO 5 — Health check
# ---------------------------------------------------------------------------
log "[5/7] Verificando saúde..."
sleep 5
flyctl checks list --app "$APP_NAME" || warn "Não foi possível listar checks"

# ---------------------------------------------------------------------------
# PASSO 6 — Secrets (execute manualmente se necessário)
# ---------------------------------------------------------------------------
log "[6/7] Verificando secrets..."
if flyctl secrets list --app "$APP_NAME" 2>/dev/null | grep -q "DATABASE_URL"; then
  log "Secrets já configurados."
else
  warn "Secrets não encontrados! Configure manualmente:"
  echo ""
  echo "  flyctl secrets set \\"
  echo "    DATABASE_URL='postgresql://user:pass@host/db?sslmode=require' \\"
  echo "    REDIS_URL='rediss://user:pass@host' \\"
  echo "    AUTH_SECRET='$(openssl rand -hex 32)' \\"
  echo "    --app $APP_NAME"
  echo ""
fi

# ---------------------------------------------------------------------------
# PASSO 7 — Status final
# ---------------------------------------------------------------------------
log "[7/7] Status do deploy..."
flyctl status --app "$APP_NAME"

echo ""
echo "======================================================"
echo -e "  ${GREEN}Deploy concluído!${NC}"
echo "  URL: https://app.licitacheck.com.br"
echo "  Logs: flyctl logs --app $APP_NAME"
echo "======================================================"
echo ""
