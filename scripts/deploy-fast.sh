#!/bin/bash
set -euo pipefail

REGION="southamerica-east1"
IMAGE="southamerica-east1-docker.pkg.dev/project-d6144ab9-9c6c-4e1a-85f/licitacheck-images/licitacheck:latest"

echo "[1/4] Buildando .next localmente (rapido, usa 4 cores do Mac)..."
ALLOW_BUILD_WITHOUT_DATABASE_URL=true npm run build

echo "[2/4] Empacotando imagem Docker (camadas cacheadas, ~15s)..."
docker build \
  --platform linux/amd64 \
  --cache-from "$IMAGE" \
  -f Dockerfile.runner \
  -t "$IMAGE" \
  .

echo "[3/4] Enviando imagem para Artifact Registry..."
docker push "$IMAGE"

echo "[4/4] Deployando Cloud Run..."
gcloud run deploy licitacheck-web \
  --region "$REGION" \
  --image "$IMAGE" \
  --timeout 900 \
  --cpu-boost \
  --concurrency 80

gcloud run deploy licitacheck-worker \
  --region "$REGION" \
  --image "$IMAGE" \
  --timeout 900 \
  --cpu-boost

echo "[OK] Deploy concluido em ~3-4 min."
echo "URL: https://app.licitacheck.com.br"
