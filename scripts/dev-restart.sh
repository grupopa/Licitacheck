#!/bin/bash
# dev-restart.sh
#
# Para o Next.js dev server, limpa o cache .next e reinicia.
# Uso: ./scripts/dev-restart.sh

set -e

echo "🛑 Parando Next.js dev server..."
pkill -f "next dev" || true
sleep 2

echo "🧹 Limpando cache .next..."
rm -rf .next
rm -rf node_modules/.cache

echo "🚀 Reiniciando dev server..."
npm run dev