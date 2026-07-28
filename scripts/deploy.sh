#!/bin/bash
set -e

VPS_HOST="${VPS_HOST:-root@77.37.68.189}"
VPS_DIR="/opt/licitacheck"
LOCAL_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "=== Deploy LicitaCheck to VPS ==="
echo "Local:  $LOCAL_DIR"
echo "Remote: $VPS_HOST:$VPS_DIR"
echo ""

# 1. Rsync — exit 23/24 are partial transfer warnings (vanished files, delete errors)
echo "[1/3] Syncing files..."
rsync -avz --delete --ignore-errors \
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
  "$LOCAL_DIR/" "$VPS_HOST:$VPS_DIR/" || {
    code=$?
    if [ "$code" -eq 23 ] || [ "$code" -eq 24 ]; then
      echo "[1/3] Rsync partial (exit $code) — files transferred OK, continuing."
    else
      echo "[1/3] Rsync failed (exit $code)."
      exit "$code"
    fi
  }

# 2. Build + restart on VPS
echo "[2/3] Building on VPS..."
ssh "$VPS_HOST" "cd $VPS_DIR && npm run build && systemctl restart licitacheck"

# 3. Verify
echo "[3/3] Verifying..."
ssh "$VPS_HOST" "systemctl is-active licitacheck"

echo ""
echo "✓ Deploy complete!"
