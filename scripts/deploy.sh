#!/bin/bash
set -euo pipefail

REGION="southamerica-east1"
IMAGE="southamerica-east1-docker.pkg.dev/project-d6144ab9-9c6c-4e1a-85f/licitacheck-images/licitacheck:latest"

echo "[1/3] Buildando imagem Docker localmente (Linux amd64)..."
docker build \
  --platform linux/amd64 \
  --cache-from "$IMAGE" \
  -t "$IMAGE" \
  .

echo "[2/3] Enviando imagem para Artifact Registry..."
docker push "$IMAGE"

echo "[3/3] Deployando Cloud Run..."
gcloud run deploy licitacheck-web \
  --region "$REGION" \
  --image "$IMAGE" \
  --timeout 600 \
  --cpu-boost \
  --concurrency 80

gcloud run deploy licitacheck-worker \
  --region "$REGION" \
  --image "$IMAGE" \
  --timeout 900 \
  --cpu-boost

echo "[OK] Deploy concluido."
echo "URL: https://app.licitacheck.com.br"
