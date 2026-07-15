#!/usr/bin/env bash
# =============================================================================
# LicitaCheck — Deploy via Docker + Fly.io (sem build local do Next.js)
# =============================================================================
# Builds no remote builder do Fly.io (mais rápido, sem Docker local)
#
# Execute no terminal:
#   cd ~/Documents/projetos/Licitacheck
#   ./scripts/deploy-fly-remote.sh
# =============================================================================

set -euo pipefail

APP_NAME="licitacheck"
REGION="gru"

log() { echo -e "\033[0;32m[DEPLOY]\033[0m $1"; }
error() { echo -e "\033[0;31m[ERROR]\033[0m $1"; exit 1; }

echo ""
echo "======================================================"
echo "  LicitaCheck — Deploy Fly.io (Remote Build)"
echo "======================================================"
echo ""

# Verificações
flyctl --version || error "flyctl não instalado"
flyctl auth whoami || error "Não autenticado no flyctl"

# Criar app se não existir
if ! flyctl apps list | grep -q " $APP_NAME "; then
  log "Criando app..."
  flyctl apps create "$APP_NAME" --region "$REGION"
fi

# Criar volume se não existir
if ! flyctl volumes list --app "$APP_NAME" 2>/dev/null | grep -q "licitacheck_data"; then
  log "Criando volume..."
  flyctl volumes create licitacheck_data --app "$APP_NAME" --region "$REGION" --size 5
fi

# Deploy com remote builder (mais rápido, usa cache)
log "Build + Deploy via remote builder..."
flyctl deploy \
  --app "$APP_NAME" \
  --remote-only \
  --wait-timeout 600 \
  --strategy immediate

log "Verificando status..."
flyctl status --app "$APP_NAME"

echo ""
echo "======================================================"
echo "  ✅ Deploy concluído!"
echo "  URL: https://app.licitacheck.com.br"
echo "======================================================"
