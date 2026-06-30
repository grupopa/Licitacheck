#!/bin/bash
# =============================================================================
# LicitaCheck — Deploy para Fly.io (região gru / São Paulo)
# =============================================================================
# Pré-requisitos:
#   brew install flyctl
#   flyctl auth login
# =============================================================================

set -e

APP_NAME="licitacheck"
REGION="gru"

echo ""
echo "======================================================"
echo "  LicitaCheck — Deploy Fly.io ($REGION)"
echo "======================================================"
echo ""

# ---------------------------------------------------------------------------
# PASSO 1 — Criar o app (apenas na primeira vez)
# ---------------------------------------------------------------------------
if ! flyctl apps list | grep -q "^$APP_NAME"; then
  echo "[1/6] Criando app '$APP_NAME' na região $REGION..."
  flyctl apps create "$APP_NAME" --machines --region "$REGION"
else
  echo "[1/6] App '$APP_NAME' já existe. Pulando criação."
fi

# ---------------------------------------------------------------------------
# PASSO 2 — Criar volume persistente (apenas na primeira vez)
# ---------------------------------------------------------------------------
if ! flyctl volumes list --app "$APP_NAME" 2>/dev/null | grep -q "licitacheck_data"; then
  echo "[2/6] Criando volume persistente para /data (Baileys + uploads)..."
  flyctl volumes create licitacheck_data \
    --app "$APP_NAME" \
    --region "$REGION" \
    --size 5
else
  echo "[2/6] Volume já existe. Pulando criação."
fi

# ---------------------------------------------------------------------------
# PASSO 3 — Configurar secrets (variáveis sensíveis)
# ---------------------------------------------------------------------------
echo ""
echo "[3/6] Verificando secrets..."
echo "      Se for a primeira vez, execute manualmente:"
echo ""
echo "  flyctl secrets set \\"
echo "    DATABASE_URL='postgresql://...' \\"
echo "    REDIS_URL='rediss://...' \\"
echo "    AUTH_SECRET='...' \\"
echo "    NEXTAUTH_SECRET='...' \\"
echo "    AUTH_COOKIE_DOMAIN='.licitacheck.com.br' \\"
echo "    CRON_SECRET='...' \\"
echo "    MONITORING_SECRET_KEY='...' \\"
echo "    ASAAS_API_KEY='...' \\"
echo "    ASAAS_ENV='production' \\"
echo "    ASAAS_WEBHOOK_TOKEN='...' \\"
echo "    ASAAS_WALLET_ID='...' \\"
echo "    BREVO_API_KEY='...' \\"
echo "    AI_LAB_API_KEY='...' \\"
echo "    AI_LAB_ADMIN_KEY='...' \\"
echo "    AI_LAB_ENABLED='true' \\"
echo "    AI_LAB_BASE_URL='https://ai-lab-j6ybwiankq-rj.a.run.app' \\"
echo "    GOOGLE_CLIENT_ID='...' \\"
echo "    GOOGLE_CLIENT_SECRET='...' \\"
echo "    ADMIN_BOOTSTRAP_EMAIL='...' \\"
echo "    ADMIN_BOOTSTRAP_PASSWORD='...' \\"
echo "    ADMIN_BOOTSTRAP_NAME='...' \\"
echo "    --app $APP_NAME"
echo ""

# ---------------------------------------------------------------------------
# PASSO 4 — Deploy
# ---------------------------------------------------------------------------
echo "[4/6] Fazendo deploy..."
flyctl deploy \
  --app "$APP_NAME" \
  --remote-only \
  --wait-timeout 300

# ---------------------------------------------------------------------------
# PASSO 5 — Domínio customizado (apenas na primeira vez)
# ---------------------------------------------------------------------------
echo ""
echo "[5/6] Para apontar o domínio app.licitacheck.com.br, execute:"
echo ""
echo "  flyctl certs add app.licitacheck.com.br --app $APP_NAME"
echo ""
echo "  Depois adicione esses registros DNS no seu provedor:"
echo "  CNAME  app  →  licitacheck.fly.dev"
echo "  (ou os IPs A/AAAA que o comando acima mostrar)"
echo ""

# ---------------------------------------------------------------------------
# PASSO 6 — Status
# ---------------------------------------------------------------------------
echo "[6/6] Status do app:"
flyctl status --app "$APP_NAME"

echo ""
echo "======================================================"
echo "  Deploy concluído!"
echo "  URL: https://app.licitacheck.com.br"
echo "  Logs: flyctl logs --app $APP_NAME"
echo "======================================================"
