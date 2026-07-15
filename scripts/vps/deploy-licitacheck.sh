#!/bin/bash
set -e

# Configuração
APP_DIR="/opt/licitacheck"
PORT=3000
DOMAIN="${1:-app.licitacheck.com.br}"

echo "=== Deploy LicitaCheck ==="

# Parar container antigo se existir
docker stop licitacheck 2>/dev/null || true
docker rm licitacheck 2>/dev/null || true

# Criar arquivo de ambiente
cat > $APP_DIR/.env << EOF
NODE_ENV=production
DATABASE_URL=postgresql://licitacheck:LICITA2024postgres@postgres:5432/licitacheck
REDIS_URL=rediss://default:fake@redis:6379
NEXTAUTH_SECRET=${NEXTAUTH_SECRET:-$(openssl rand -base64 32)}
NEXTAUTH_URL=https://$DOMAIN
AUTH_SECRET=${AUTH_SECRET:-$(openssl rand -base64 32)}
NEXT_PUBLIC_APP_URL=https://$DOMAIN
ASAAS_API_KEY=${ASAAS_API_KEY}
ASAAS_ENV=production
ASAAS_WEBHOOK_TOKEN=${ASAAS_WEBHOOK_TOKEN}
ASAAS_WALLET_ID=${ASAAS_WALLET_ID}
BREVO_API_KEY=${BREVO_API_KEY}
AI_LAB_API_KEY=${AI_LAB_API_KEY}
AI_LAB_ADMIN_KEY=${AI_LAB_ADMIN_KEY}
AI_LAB_BASE_URL=http://ai-lab:3000
AI_LAB_ENABLED=true
GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID}
GOOGLE_CLIENT_SECRET=${GOOGLE_CLIENT_SECRET}
EOF

# Build da imagem
cd $APP_DIR
docker build -t licitacheck:latest .

# Rodar container
docker run -d \
  --name licitacheck \
  --restart unless-stopped \
  -p 127.0.0.1:$PORT:$PORT \
  --env-file $APP_DIR/.env \
  -v $APP_DIR/data:/app/data \
  licitacheck:latest

echo "LicitaCheck deployado na porta $PORT"
