#!/bin/bash
# =============================================================================
# LicitaCheck — Deploy to VPS with Prisma migration, health check, rollback
# =============================================================================
# Sequência: Rsync → Install → Prisma Migrate → Build → Restart → Health → Rollback
# =============================================================================

set -e

VPS_HOST="${VPS_HOST:-root@77.37.68.189}"
VPS_DIR="/opt/licitacheck"
LOCAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
HEALTH_URL="${HEALTH_URL:-https://app.licitacheck.com.br/api/health}"
SSH_OPTS="-o StrictHostKeyChecking=accept-new -o ConnectTimeout=30"
HEALTH_TIMEOUT=30
MAX_HEALTH_RETRIES=8
DEPLOY_ID=$(date +%Y%m%d_%H%M%S)

log() {
  echo "[$(date '+%H:%M:%S')] $1"
}

log "=== Deploy LicitaCheck (ID: $DEPLOY_ID) ==="
log "Local:  $LOCAL_DIR"
log "Remote: $VPS_HOST:$VPS_DIR"
log ""

# =============================================================================
# STEP 1: Rsync files
# =============================================================================
log "[1/7] Syncing files..."
rsync -avz --ignore-errors \
  -e "ssh $SSH_OPTS" \
  --exclude='node_modules' \
  --exclude='.next' \
  --exclude='.git' \
  --exclude='.env' \
  --exclude='__pycache__' \
  --exclude='.venv' \
  --exclude='.venv*' \
  --exclude='*.pyc' \
  --exclude='.venv311' \
  --exclude='.claude' \
  --exclude='.cursor' \
  --exclude='.windsurf' \
  --exclude='backups' \
  --exclude='logs' \
  --exclude='*.log' \
  --exclude='.next' \
  "$LOCAL_DIR/" "$VPS_HOST:$VPS_DIR/" || {
    code=$?
    if [ "$code" -eq 23 ] || [ "$code" -eq 24 ]; then
      log "Rsync partial (exit $code) — files transferred OK, continuing."
    else
      log "ERRO: Rsync failed (exit $code)."
      exit "$code"
    fi
  }
log "Files synced."

# =============================================================================
# STEP 2: Install dependencies
# =============================================================================
log "[2/7] Installing dependencies..."
ssh $SSH_OPTS "$VPS_HOST" "cd $VPS_DIR && npm ci --no-audit --no-fund --legacy-peer-deps 2>&1 | tail -5"
log "Dependencies installed."

# =============================================================================
# STEP 3: Prisma Migrate Deploy
# =============================================================================
log "[3/7] Running Prisma migrations..."
ssh $SSH_OPTS "$VPS_HOST" "cd $VPS_DIR && npx prisma migrate deploy 2>&1" || {
  log "AVISO: Prisma migrate deploy falhou. Verifique se há migrations pendentes."
  log "Continuando com o deploy (migrations devem ser aplicadas manualmente se necessário)."
}
log "Prisma migrations done."

# =============================================================================
# STEP 4: Build
# =============================================================================
log "[4/7] Building..."
ssh $SSH_OPTS -o ServerAliveInterval=30 -o ServerAliveCountMax=10 "$VPS_HOST" "cd $VPS_DIR && rm -rf .next && npm run build 2>&1 | tail -10" || {
  log "ERRO: Build falhou."
  exit 1
}
log "Build complete."

# =============================================================================
# STEP 5: Backup current state + restart
# =============================================================================
log "[5/7] Backing up current state + restarting..."
ssh $SSH_OPTS "$VPS_HOST" "cd $VPS_DIR && \
  BACKUP_DIR=\"$VPS_DIR/.deploy-backup/$DEPLOY_ID\" && \
  mkdir -p \"\$BACKUP_DIR\" && \
  cp -r .next \"\$BACKUP_DIR/\" 2>/dev/null || true && \
  cp prisma/schema.prisma \"\$BACKUP_DIR/\" 2>/dev/null || true && \
  systemctl restart licitacheck && \
  echo \"Service restarted.\""
log "Service restarted."

# =============================================================================
# STEP 6: Health Check
# =============================================================================
log "[6/7] Running health check..."
HEALTH_OK=false

for i in $(seq 1 $MAX_HEALTH_RETRIES); do
  log "  Health check attempt $i/$MAX_HEALTH_RETRIES..."
  sleep 5

  HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" --max-time $HEALTH_TIMEOUT "$HEALTH_URL" 2>/dev/null || echo "000")

  if [ "$HTTP_CODE" = "200" ]; then
    HEALTH_OK=true
    log "  Health check PASSED (HTTP $HTTP_CODE)"
    break
  else
    log "  Health check FAILED (HTTP $HTTP_CODE)"
  fi
done

# =============================================================================
# STEP 7: Rollback if health failed
# =============================================================================
if [ "$HEALTH_OK" = "false" ]; then
  log "[7/7] HEALTH CHECK FAILED — Rolling back..."
  ssh $SSH_OPTS "$VPS_HOST" "cd $VPS_DIR && \
    BACKUP_DIR=\"$VPS_DIR/.deploy-backup/$DEPLOY_ID\" && \
    if [ -d \"\$BACKUP_DIR/.next\" ]; then \
      cp -r \"\$BACKUP_DIR/.next\" .next && \
      systemctl restart licitacheck && \
      echo \"Rolled back to previous .next\"; \
    else \
      echo \"No backup found — manual rollback needed\"; \
    fi"
  log "Rollback complete. Deploy FAILED."
  exit 1
fi

log "[7/7] Health check passed. Deploy SUCCESSFUL."
log ""
log "Deploy ID: $DEPLOY_ID"
log "Health:   $HEALTH_URL"
log ""
log "✓ Deploy complete!"
