#!/bin/bash
# =============================================================================
# LicitaCheck — Backup automático do PostgreSQL
# =============================================================================
# Uso:
#   ./scripts/pg-backup.sh              # backup local
#   ./scripts/pg-backup.sh /backups    # backup em diretório específico
#   DATABASE_URL="..." ./scripts/pg-backup.sh  # backup de DB remoto
#
# Cron diário (adicionar via crontab -e no VPS):
#   0 2 * * * /opt/licitacheck/scripts/pg-backup.sh /opt/licitacheck/backups >> /var/log/licitacheck-backup.log 2>&1
# =============================================================================

set -euo pipefail

# ── Configuração ─────────────────────────────────────────────────────────────
BACKUP_DIR="${1:-$BACKUP_DIR}"
DATABASE_URL="${DATABASE_URL:?DATABASE_URL não definido}"
RETENTION_DAYS="${RETENTION_DAYS:-7}"
DATE=$(date +%Y%m%d_%H%M%S)
HOSTNAME=$(hostname -s 2>/dev/null || echo "unknown")
LOG_FILE="${BACKUP_DIR:-/tmp}/backup-${DATE}.log"

# ── Resolve backup directory ────────────────────────────────────────────────
if [ -z "$BACKUP_DIR" ]; then
  if command -v ssh >/dev/null 2>&1 && [[ "$DATABASE_URL" == *"localhost"* ]]; then
    BACKUP_DIR="/opt/licitacheck/backups"
  else
    BACKUP_DIR="/tmp/licitacheck-backups"
  fi
fi

mkdir -p "$BACKUP_DIR"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

error_exit() {
  log "ERRO: $1"
  exit 1
}

# ── Validação de pré-requisitos ──────────────────────────────────────────────
if ! command -v pg_dump >/dev/null 2>&1; then
  error_exit "pg_dump não encontrado. Instale: sudo apt install postgresql-client"
fi

if ! command -v gzip >/dev/null 2>&1; then
  error_exit "gzip não encontrado"
fi

log "Início do backup — DB: $(echo "$DATABASE_URL" | sed 's|://.*@|://***@|')"

# ── Executar pg_dump ────────────────────────────────────────────────────────
DUMP_FILE="${BACKUP_DIR}/licitacheck_${HOSTNAME}_${DATE}.sql.gz"

if pg_dump "$DATABASE_URL" \
  --no-owner \
  --no-privileges \
  --no-comments \
  --verbose \
  2>>"$LOG_FILE" | gzip -9 > "$DUMP_FILE"; then

  FILE_SIZE=$(du -h "$DUMP_FILE" | cut -f1)
  log "Backup concluído: $DUMP_FILE ($FILE_SIZE)"
else
  error_exit "pg_dump falhou. Verifique $LOG_FILE para detalhes."
fi

# ── Validação do backup ─────────────────────────────────────────────────────
if [ ! -f "$DUMP_FILE" ] || [ ! -s "$DUMP_FILE" ]; then
  error_exit "Arquivo de backup vazio ou inexistente: $DUMP_FILE"
fi

DUMP_LINES=$(zcat "$DUMP_FILE" 2>/dev/null | wc -l)
if [ "$DUMP_LINES" -lt 100 ]; then
  error_exit "Backup muito pequeno ($DUMP_LINES linhas) — possível dump vazio"
fi

log "Validação: $DUMP_LINES linhas no dump"

# ── Rotação: remover backups antigos ────────────────────────────────────────
DELETED=$(find "$BACKUP_DIR" -name "licitacheck_*.sql.gz" -mtime +$RETENTION_DAYS -delete -print 2>/dev/null | wc -l | tr -d ' ')
log "Rotação: $DELETED backup(s) antigo(s) removido(s) (> $RETENTION_DAYS dias)"

# ── Resumo ──────────────────────────────────────────────────────────────────
TOTAL_FILES=$(find "$BACKUP_DIR" -name "licitacheck_*.sql.gz" | wc -l | tr -d ' ')
log "Total de backups: $TOTAL_FILES (retenção: $RETENTION_DAYS dias)"
log "Backup concluído com sucesso"

exit 0
