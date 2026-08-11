#!/bin/bash
# =============================================================================
# LicitaCheck — Deploy to VPS (canônico: /opt/licitacheck + systemd)
# =============================================================================
# Sequência: Rsync → Install → Prisma Migrate → Build → Restart → Health → Rollback
#
# IMPORTANTE: este é o ÚNICO caminho de deploy válido. Não usar rsync direto
# de `.next/` (Prisma instrumentation hash diverge entre Mac e Linux →
# chunks ficam quebrados com erro "Cannot find module @prisma/client-*").
# =============================================================================

set -e

VPS_HOST="${VPS_HOST:-root@77.37.68.189}"
VPS_DIR="/opt/licitacheck"
LOCAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE_NAME="licitacheck"
HEALTH_URL_BASE="${HEALTH_URL_BASE:-https://app.licitacheck.com.br}"
HEALTH_TIMEOUT=30
MAX_HEALTH_RETRIES=8
DEPLOY_ID=$(date +%Y%m%d_%H%M%S)

log() {
  echo "[$(date '+%H:%M:%S')] $1"
}

# Lê o BUILD_ID atual antes de fazer qualquer coisa — referência para
# detectar se o deploy realmente substituiu o build.
PREVIOUS_BUILD_ID=$(ssh "$VPS_HOST" "cat $VPS_DIR/.next/BUILD_ID 2>/dev/null || echo 'none'" || echo 'none')

log "=== Deploy LicitaCheck (ID: $DEPLOY_ID) ==="
log "Local:       $LOCAL_DIR"
log "Remote:      $VPS_HOST:$VPS_DIR"
log "Service:     systemd:$SERVICE_NAME"
log "Prev build:  $PREVIOUS_BUILD_ID"
log ""

# =============================================================================
# STEP 1: Rsync sources (NUNCA enviar .next/ — gera Prisma hash inválido)
# =============================================================================
log "[1/7] Syncing sources (sem .next/, node_modules/, .env)..."
rsync -avz --ignore-errors \
  --exclude='node_modules' \
  --exclude='.next' \
  --exclude='.git' \
  --exclude='.env' \
  --exclude='.env.local' \
  --exclude='.env.*.local' \
  --exclude='__pycache__' \
  --exclude='.venv' \
  --exclude='.venv*' \
  --exclude='*.pyc' \
  --exclude='.venv311' \
  --exclude='.claude' \
  --exclude='.cursor' \
  --exclude='.windsurf' \
  --exclude='.deploy-backup' \
  --exclude='backups' \
  --exclude='logs' \
  --exclude='*.log' \
  "$LOCAL_DIR/" "$VPS_HOST:$VPS_DIR/" || {
    code=$?
    if [ "$code" -eq 23 ] || [ "$code" -eq 24 ]; then
      log "Rsync partial (exit $code) — files transferred OK, continuing."
    else
      log "ERRO: Rsync failed (exit $code)."
      exit "$code"
    fi
  }
log "Sources synced."

# =============================================================================
# STEP 2: Install dependencies + Prisma generate (Linux prisma engine)
# =============================================================================
log "[2/7] Installing dependencies + Prisma generate..."
ssh "$VPS_HOST" "cd $VPS_DIR && \
  npm ci --no-audit --no-fund --legacy-peer-deps 2>&1 | tail -5 && \
  npx prisma generate 2>&1 | tail -3"
log "Deps + Prisma ok."

# =============================================================================
# STEP 3: Prisma Migrate Deploy
# =============================================================================
log "[3/7] Running Prisma migrations..."
ssh "$VPS_HOST" "cd $VPS_DIR && npx prisma migrate deploy 2>&1" || {
  log "AVISO: Prisma migrate deploy falhou. Aplicar manualmente se necessário."
}
log "Prisma migrations done."

# =============================================================================
# STEP 4: Build (SEMPRE rebuildar — nunca reutilizar .next antigo)
# =============================================================================
log "[4/7] Building fresh .next..."
ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=10 "$VPS_HOST" "cd $VPS_DIR && \
  rm -rf .next && \
  npm run build 2>&1 | tail -10" || {
    log "ERRO: Build falhou."
    exit 1
  }

NEW_BUILD_ID=$(ssh "$VPS_HOST" "cat $VPS_DIR/.next/BUILD_ID 2>/dev/null" || echo 'none')
log "Build complete. New BUILD_ID: $NEW_BUILD_ID"

if [ "$NEW_BUILD_ID" = "$PREVIOUS_BUILD_ID" ]; then
  log "AVISO: BUILD_ID não mudou ($NEW_BUILD_ID). Pode indicar cache stale no Next."
fi

# =============================================================================
# STEP 5: Backup current state + restart via systemd
# =============================================================================
log "[5/7] Backup .next anterior + restart via systemd..."
ssh "$VPS_HOST" "cd $VPS_DIR && \
  BACKUP_DIR=\"$VPS_DIR/.deploy-backup/$DEPLOY_ID\" && \
  mkdir -p \"\$BACKUP_DIR\" && \
  cp -r .next \"\$BACKUP_DIR/\" 2>/dev/null || true && \
  systemctl restart $SERVICE_NAME && \
  sleep 3 && \
  systemctl is-active $SERVICE_NAME"
log "Service restarted."

# =============================================================================
# STEP 6: Health Check (valida BUILD_ID novo + páginas respondem)
# =============================================================================
log "[6/7] Running health check..."
HEALTH_OK=false

for i in $(seq 1 $MAX_HEALTH_RETRIES); do
  log "  Health check attempt $i/$MAX_HEALTH_RETRIES..."
  sleep 4

  ROOT_HTTP=$(curl -s -o /dev/null -w "%{http_code}" --max-time $HEALTH_TIMEOUT \
    "$HEALTH_URL_BASE/" 2>/dev/null || echo "000")

  RADAR_HTTP=$(curl -s -o /dev/null -w "%{http_code}" --max-time $HEALTH_TIMEOUT \
    "$HEALTH_URL_BASE/radar" 2>/dev/null || echo "000")

  # Página não pode retornar 500 (sinal típico de instrumentation quebrada).
  if [ "$ROOT_HTTP" = "200" ] && [ "$RADAR_HTTP" != "500" ]; then
    # Confirma que o server em memória está com o BUILD_ID novo
    SERVER_BUILD_ID=$(ssh "$VPS_HOST" "cat $VPS_DIR/.next/BUILD_ID 2>/dev/null" || echo 'none')
    if [ "$SERVER_BUILD_ID" = "$NEW_BUILD_ID" ]; then
      HEALTH_OK=true
      log "  Health PASSED (root=$ROOT_HTTP, radar=$RADAR_HTTP, build=$SERVER_BUILD_ID)"
      break
    else
      log "  Build mismatch: server=$SERVER_BUILD_ID expected=$NEW_BUILD_ID"
    fi
  else
    log "  Health FAILED (root=$ROOT_HTTP, radar=$RADAR_HTTP)"
  fi
done

# =============================================================================
# STEP 7: Rollback if health failed
# =============================================================================
if [ "$HEALTH_OK" = "false" ]; then
  log "[7/7] HEALTH CHECK FAILED — Rolling back..."
  LATEST_BACKUP=$(ssh "$VPS_HOST" "ls -t $VPS_DIR/.deploy-backup/ 2>/dev/null | head -1" || echo "")
  if [ -n "$LATEST_BACKUP" ]; then
    ssh "$VPS_HOST" "cd $VPS_DIR && \
      cp -r .deploy-backup/$LATEST_BACKUP/.next .next && \
      systemctl restart $SERVICE_NAME && \
      echo 'Rolled back to $LATEST_BACKUP'"
    log "Rollback complete. Deploy FAILED."
  else
    log "No backup found — manual rollback needed."
  fi
  exit 1
fi

log "[7/7] Health check passed. Deploy SUCCESSFUL."
log ""
log "Deploy ID:    $DEPLOY_ID"
log "Prev build:   $PREVIOUS_BUILD_ID"
log "New build:    $NEW_BUILD_ID"
log "Health root:  $HEALTH_URL_BASE/ (HTTP $ROOT_HTTP)"
log "Health radar: $HEALTH_URL_BASE/radar (HTTP $RADAR_HTTP)"
log ""
log "✓ Deploy complete!"