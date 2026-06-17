#!/bin/bash
# Script para popular o catálogo CATMAT/CATSER em produção via API.
# Executa chamadas incrementais ao endpoint /api/catalogo/sync.
#
# Uso: ADMIN_COOKIE="session=..." BASE_URL="https://..." ./scripts/sync-catalog-full.sh
#
# O catálogo CATMAT tem ~342k itens (685 páginas de 500).
# O catálogo CATSER tem ~3k itens (6 páginas de 500).
# Este script faz 200 páginas por chamada, descansando entre batches.

set -euo pipefail

BASE_URL="${BASE_URL:-https://app.licitacheck.com.br}"
ADMIN_COOKIE="${ADMIN_COOKIE:?Defina ADMIN_COOKIE com o cookie de sessão admin}"
PAGES_PER_BATCH=3
PAGE_SIZE=500
SLEEP_BETWEEN_BATCHES=2

echo "=== Sync CATSER (small catalog ~6 pages) ==="
echo "Syncing CATSER pages 1-6..."
curl -s -X POST "$BASE_URL/api/catalogo/sync" \
  -H "Content-Type: application/json" \
  -H "Cookie: $ADMIN_COOKIE" \
  -d "{\"type\":\"CATSER\",\"page\":1,\"maxPages\":6,\"pageSize\":$PAGE_SIZE}" | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'  CATSER: {d.get(\"pagesSynced\",0)} pages, {d.get(\"recordsSaved\",0)} records')"

echo ""
echo "=== Sync CATMAT (large catalog ~685 pages) ==="
echo "Cada batch = $PAGES_PER_BATCH pages x $PAGE_SIZE items = $((PAGES_PER_BATCH * PAGE_SIZE)) records"
echo ""

TOTAL_BATCHES=229  # ceil(685 / 3)
for ((BATCH=0; BATCH<TOTAL_BATCHES; BATCH++)); do
  START_PAGE=$((BATCH * PAGES_PER_BATCH + 1))
  END_PAGE=$((START_PAGE + PAGES_PER_BATCH - 1))
  echo "[$((BATCH+1))/$TOTAL_BATCHES] Syncing CATMAT pages $START_PAGE-$END_PAGE..."

  RESULT=$(curl -s -X POST "$BASE_URL/api/catalogo/sync" \
    -H "Content-Type: application/json" \
    -H "Cookie: $ADMIN_COOKIE" \
    -d "{\"type\":\"CATMAT\",\"page\":$START_PAGE,\"maxPages\":$PAGES_PER_BATCH,\"pageSize\":$PAGE_SIZE}")

  PAGES_SYNCED=$(echo "$RESULT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('pagesSynced',0))" 2>/dev/null || echo "0")
  RECORDS_SAVED=$(echo "$RESULT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('recordsSaved',0))" 2>/dev/null || echo "0")

  echo "  CATMAT batch: $PAGES_SYNCED pages, $RECORDS_SAVED records"

  if [ "$PAGES_SYNCED" = "0" ] || [ "$RECORDS_SAVED" = "0" ]; then
    echo "  No more pages. CATMAT sync complete."
    break
  fi

  echo "  Sleeping ${SLEEP_BETWEEN_BATCHES}s..."
  sleep $SLEEP_BETWEEN_BATCHES
done

echo ""
echo "=== Sync completo! ==="
echo "Agora o CATMAT/CATSER deve funcionar na busca."
