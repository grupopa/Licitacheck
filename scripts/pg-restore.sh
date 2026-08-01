#!/bin/bash
# =============================================================================
# LicitaCheck — Restore do PostgreSQL
# =============================================================================
# Uso:
#   ./scripts/pg-restore.sh backup_20260731_030000.sql.gz    # restaurar arquivo específico
#   ./scripts/pg-restore.sh --latest                          # restaurar último backup
# =============================================================================

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/opt/licitacheck/backups}"
DATABASE_URL="${DATABASE_URL:?DATABASE_URL não definido}"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1"
}

error_exit() {
  log "ERRO: $1"
  exit 1
}

# ── Resolver arquivo de backup ──────────────────────────────────────────────
BACKUP_FILE="$1"

if [ -z "$BACKUP_FILE" ]; then
  BACKUP_FILE=$(ls -t "$BACKUP_DIR"/licitacheck_*.sql.gz 2>/dev/null | head -1)
  if [ -z "$BACKUP_FILE" ]; then
    error_exit "Nenhum backup encontrado em $BACKUP_DIR"
  fi
  log "Usando último backup: $BACKUP_FILE"
fi

if [ ! -f "$BACKUP_FILE" ]; then
  error_exit "Arquivo não encontrado: $BACKUP_FILE"
fi

# ── Validação pré-restore ───────────────────────────────────────────────────
if ! command -v pg_restore >/dev/null && ! command -v zcat >/dev/null; then
  error_exit "pg_restore ou gzip não encontrado"
fi

DUMP_LINES=$(zcat "$BACKUP_FILE" 2>/dev/null | wc -l)
if [ "$DUMP_LINES" -lt 100 ]; then
  error_exit "Backup inválido ($DUMP_LINES linhas)"
fi

log "Restaurando de: $BACKUP_FILE ($DUMP_LINES linhas)"
log AVISO: "Este comando vai SOBRESCREVER todos os dados do banco!"

# ── Confirmar ────────────────────────────────────────────────────────────────
if [ "$FORCE_RESTORE" != "true" ]; then
  read -p "Confirma restore? (s/N): " CONFIRM
  if [ "$CONFIRM" != "s" ] && [ "$CONFIRM" != "S" ]; then
    log "Restore cancelado"
    exit 0
  fi
fi

# ── Executar restore ────────────────────────────────────────────────────────
log "Executando restore..."

if zcat "$BACKUP_FILE" | psql "$DATABASE_URL" 2>>/dev/null; then
  log "Restore concluído com sucesso"
else
  error_exit "Restore falhou — verifique os logs do PostgreSQL"
fi

log "Restore finalizado em: $(date '+%Y-%m-%d %H:%M:%S')"

exit 0
