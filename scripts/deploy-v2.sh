#!/bin/bash
# =============================================================================
# LicitaCheck v2.0 - Deploy Script para Google Cloud Platform
# =============================================================================
# Uso: ./scripts/deploy-v2.sh [ambiente]
# Ambientes: staging | production
# =============================================================================

set -euo pipefail

# Cores
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configurações
PROJECT_ID="project-d6144ab9-9c6c-4e1a-85f"
REGION="southamerica-east1"
IMAGE_NAME="licitacheck-images/licitacheck"
SERVICE_WEB="licitacheck-web"
SERVICE_WORKER="licitacheck-worker"

# Parse argumentos
AMBIENTE="${1:-production}"
TAG="${AMBIENTE}-$(date +%Y%m%d-%H%M%S)"

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}🚀 LicitaCheck v2.0 Deploy${NC}"
echo -e "${GREEN}========================================${NC}"
echo "Ambiente: $AMBIENTE"
echo "Tag: $TAG"
echo ""

# -----------------------------------------------------------------------------
# 1. Validações
# -----------------------------------------------------------------------------
echo -e "${YELLOW}📋 1/6: Validando ambiente...${NC}"

if ! command -v gcloud &> /dev/null; then
    echo -e "${RED}❌ gcloud CLI não encontrado. Instale via: brew install google-cloud-sdk${NC}"
    exit 1
fi

gcloud config get-value project | grep -q "$PROJECT_ID" || {
    echo -e "${YELLOW}⚠️ Configurando projeto...${NC}"
    gcloud config set project "$PROJECT_ID"
}

echo -e "${GREEN}✅ Ambiente validado${NC}"
echo ""

# -----------------------------------------------------------------------------
# 2. Gerar Prisma Client
# -----------------------------------------------------------------------------
echo -e "${YELLOW}📦 2/6: Gerando Prisma Client...${NC}"
PRISMA_CLIENT_ENGINE_TYPE=library npx prisma generate
echo -e "${GREEN}✅ Prisma Client gerado${NC}"
echo ""

# -----------------------------------------------------------------------------
# 3. Build da imagem Docker
# -----------------------------------------------------------------------------
echo -e "${YELLOW}🏗️ 3/6: Buildando imagem Docker...${NC}"

IMAGE_TAG="$REGION-docker.pkg.dev/$PROJECT_ID/$IMAGE_NAME:$TAG"
IMAGE_LATEST="$REGION-docker.pkg.dev/$PROJECT_ID/$IMAGE_NAME:latest"

docker build \
    --cache-from "$IMAGE_LATEST" \
    --build-arg BUILDKIT_INLINE_CACHE=1 \
    -t "$IMAGE_TAG" \
    -t "$IMAGE_LATEST" \
    .

echo -e "${GREEN}✅ Imagem buildada: $IMAGE_TAG${NC}"
echo ""

# -----------------------------------------------------------------------------
# 4. Push para Artifact Registry
# -----------------------------------------------------------------------------
echo -e "${YELLOW}📤 4/6: Enviando imagem para Artifact Registry...${NC}"

docker push "$IMAGE_TAG"
docker push "$IMAGE_LATEST"

echo -e "${GREEN}✅ Imagem enviada${NC}"
echo ""

# -----------------------------------------------------------------------------
# 5. Deploy Web Service
# -----------------------------------------------------------------------------
echo -e "${YELLOW}🌐 5/6: Deployando serviço Web...${NC}"

gcloud run deploy "$SERVICE_WEB" \
    --image "$IMAGE_LATEST" \
    --region "$REGION" \
    --platform managed \
    --allow-unauthenticated \
    --min-instances 1 \
    --max-instances 10 \
    --memory 1Gi \
    --cpu 1 \
    --timeout 60s \
    --concurrency 80 \
    --port 3000 \
    --set-env-vars "NODE_ENV=production" \
    --set-env-vars "AI_PROVIDER=deepseek" \
    --set-env-vars "RUN_DB_MIGRATE_ON_START=true" \
    --set-env-vars "RUN_GIN_INDEXES_ON_START=true" \
    --set-env-vars "RUN_BACKGROUND_JOBS_IN_WEB=true" \
    --quiet

echo -e "${GREEN}✅ Web service deployado${NC}"
echo ""

# -----------------------------------------------------------------------------
# 6. Deploy Worker Service
# -----------------------------------------------------------------------------
echo -e "${YELLOW}⚙️ 6/6: Deployando serviço Worker...${NC}"

gcloud run deploy "$SERVICE_WORKER" \
    --image "$IMAGE_LATEST" \
    --region "$REGION" \
    --platform managed \
    --no-allow-unauthenticated \
    --min-instances 1 \
    --max-instances 5 \
    --memory 2Gi \
    --cpu 2 \
    --timeout 300s \
    --set-env-vars "NODE_ENV=production" \
    --set-env-vars "AI_PROVIDER=deepseek" \
    --set-env-vars "APP_ROLE=worker" \
    --set-env-vars "RUN_DB_MIGRATE_ON_START=false" \
    --set-env-vars "RADAR_DIGEST_SCHEDULER_ENABLED=true" \
    --set-env-vars "MONITORING_ORCHESTRATOR_SCHEDULER_ENABLED=true" \
    --set-env-vars "DOCUMENT_INGESTION_QUEUE_SCHEDULER_ENABLED=true" \
    --set-env-vars "PRICING_WORKER_ENABLED=true" \
    --quiet

echo -e "${GREEN}✅ Worker service deployado${NC}"
echo ""

# -----------------------------------------------------------------------------
# Resumo
# -----------------------------------------------------------------------------
WEB_URL=$(gcloud run services describe "$SERVICE_WEB" --region "$REGION" --format "value(status.url)")

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}✅ Deploy concluído com sucesso!${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo "🌐 Web: $WEB_URL"
echo "🏷️  Tag: $TAG"
echo "📅 Data: $(date)"
echo ""