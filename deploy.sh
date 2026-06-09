#!/bin/bash
set -euo pipefail

echo "=========================================="
echo "🚀 Iniciando deploy do LicitaCheck..."
echo "=========================================="

echo "📦 1/3: Fazendo build da nova imagem no Cloud Build..."
gcloud builds submit --config cloudbuild.yaml .

echo ""
echo "🌐 2/3: Fazendo deploy do serviço Web..."
gcloud run deploy licitacheck-web \
  --image southamerica-east1-docker.pkg.dev/project-d6144ab9-9c6c-4e1a-85f/licitacheck-images/licitacheck:latest \
  --region southamerica-east1 \
  --update-env-vars AI_PROVIDER=deepseek \
  --quiet

echo ""
echo "⚙️ 3/3: Fazendo deploy do serviço Worker..."
gcloud run deploy licitacheck-worker \
  --image southamerica-east1-docker.pkg.dev/project-d6144ab9-9c6c-4e1a-85f/licitacheck-images/licitacheck:latest \
  --region southamerica-east1 \
  --update-env-vars AI_PROVIDER=deepseek \
  --quiet

echo ""
echo "=========================================="
echo "✅ Deploy concluído com sucesso!"
echo "=========================================="
