#!/bin/bash
set -e

VPS_HOST="${VPS_HOST:-root@77.37.68.189}"
VPS_DIR="/opt/Licitacheck"
LOCAL_DIR="$(cd "$(dirname "$0")/../.." && pwd)"

echo "=== Deploy LicitaCheck to VPS ==="
echo "Local:  $LOCAL_DIR"
echo "Remote: $VPS_HOST:$VPS_DIR"
echo ""

# 1. Rsync
echo "[1/3] Syncing files..."
rsync -avz --delete \
  --exclude='node_modules' \
  --exclude='.next' \
  --exclude='.git' \
  --exclude='.env' \
  "$LOCAL_DIR/" "$VPS_HOST:$VPS_DIR/"

# 2. Build + restart on VPS
echo "[2/3] Building on VPS..."
ssh "$VPS_HOST" "cd $VPS_DIR && npm run build && systemctl restart licitacheck"

# 3. Verify
echo "[3/3] Verifying..."
ssh "$VPS_HOST" "systemctl is-active licitacheck"

echo ""
echo "✓ Deploy complete!"
