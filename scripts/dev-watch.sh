#!/bin/bash
# dev-watch.sh
#
# Watcher que detecta mudanças em arquivos .ts/.tsx e reinicia o dev server automaticamente.
# Uso: ./scripts/dev-watch.sh

set -e

echo "👀 Iniciando watcher de arquivos..."
echo "📁 Monitorando: server/, app/, components/, lib/"
echo "🛑 Pressione Ctrl+C para parar"
echo ""

WATCH_DIRS="server app components lib"
RESTART_SCRIPT="$(dirname "$0")/dev-restart.sh"

# Função para reiniciar o dev server
restart_dev() {
  echo ""
  echo "🔄 Mudança detectada! Reiniciando dev server..."
  pkill -f "next dev" 2>/dev/null || true
  sleep 1
  rm -rf .next node_modules/.cache 2>/dev/null || true
  nohup npm run dev > /tmp/next-dev.log 2>&1 &
  echo "✅ Dev server reiniciado (PID: $!)"
  echo "📋 Logs: tail -f /tmp/next-dev.log"
}

# Inicia o dev server pela primeira vez
restart_dev

# Monitora mudanças usando fswatch (macOS) ou inotifywait (Linux)
if command -v fswatch &> /dev/null; then
  echo "🔧 Usando fswatch para monitorar arquivos..."
  fswatch -r -o $WATCH_DIRS | while read -r; do
    restart_dev
  done
elif command -v inotifywait &> /dev/null; then
  echo "🔧 Usando inotifywait para monitorar arquivos..."
  while inotifywait -r -e modify,create,delete $WATCH_DIRS; do
    restart_dev
  done
else
  echo "❌ Nenhum watcher encontrado!"
  echo "📦 Instale um dos seguintes:"
  echo "   macOS: brew install fswatch"
  echo "   Linux: sudo apt install inotify-tools"
  exit 1
fi