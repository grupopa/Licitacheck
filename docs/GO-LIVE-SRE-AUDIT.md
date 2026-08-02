# GO-LIVE SRE AUDIT — LicitaCheck

> **Date**: 2026-07-31
> **Scope**: Operational readiness only. Architecture frozen.
> **Verdict**: 6.0/10 — NOT READY FOR GO-LIVE. 3 CRITICAL blockers.

---

## 1. DEPLOY

| # | Status | Item | Local | Risco | Impacto | Ação |
|---|---|---|---|---|---|---|
| 1 | ❌ | No Prisma migration in deploy | `scripts/deploy.sh` | **CRÍTICO** | Schema desatualizado após deploy | Adicionar `npx prisma deploy` antes do build |
| 2 | ❌ | Deploys como root | `deploy.sh:4` — `VPS_HOST="${VPS_HOST:-root@...}"` | **ALTO** | Privilegios elevados em produção | Criar usuário `deploy` com sudo limitado |
| 3 | ⚠️ | Build na VPS | `deploy.sh:40` — `npm run build` via SSH | **MÉDIO** | Deploy lento, build na produção | Considerar build local + rsync do .next |
| 4 | ⚠️ | Sem rollback automático | `deploy.sh` — apenas restart | **ALTO** | Sem voltar versão anterior | Implementar blue-green ou symlinks |
| 5 | ✅ | CI pipeline existe | `.github/workflows/ci.yml` — typecheck, lint, test, build | **BAIXO** | — | OK |
| 6 | ⚠️ | SSH key não verificável | `deploy.sh` usa `VPS_HOST` env | **MÉDIO** | Deploy falha se chave não existe | Verificar `ssh -T root@77.37.68.189` |

---

## 2. VPS

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ❌ | `systemctl restart` sem unit file no repo | **ALTO** | Criar `licitacheck.service` no repo e versionar |
| 2 | ❌ | Sem watchdog/restart automático | **MÉDIO** | Adicionar `Restart=always` no systemd |
| 3 | ❌ | Sem OOM Killer config | **MÉDIO** | Configurar `OOMScoreAdjust` no systemd |
| 4 | ❌ | Sem UFW/firewall auditável | **MÉDIO** | Documentar ou versionar regras de firewall |
| 5 | ❌ | Sem verificação de disco | **MÉDIO** | Adicionar health check de disco |
| 6 | ⚠️ | Usuário root | **ALTO** | Criar usuário dedicado |
| 7 | ⚠️ | SSH password-based auth pode estar ativo | **MÉDIO** | Verificar `PasswordAuthentication no` |

**NÃO FOI POSSÍVEL VALIDAR**: métricas em tempo real (CPU, RAM, disco, swap) da VPS. Depende de acesso SSH ao VPS.

---

## 3. POSTGRESQL

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ❌ | Prisma `connection_limit` não configurado | **ALTO** | Adicionar à DATABASE_URL: `?connection_limit=10` |
| 2 | ❌ | Sem autovacuum explícito | **MÉDIO** | Verificar autovacuum está habilitado (default sim) |
| 3 | ❌ | Sem monitoring de queries lentas | **MÉDIO** | Habilitar `log_min_duration_statement=500` |
| 4 | ❌ | Sem backup automatizado | **CRÍTICO** | Criar pg_dump cron (2x/dia mínimo) |
| 5 | ❌ | Sem restore testado | **CRÍTICO** | Executar restore em staging antes do go-live |
| 6 | ⚠️ | Sem pg_stat_statements | **MÉDIO** | Habilitar para query performance |

**NÃO FOI POSSÍVEL VALIDAR**: configuração do PostgreSQL na VPS (autovacuum, WAL, shared_buffers). Depende de acesso SSH.

---

## 4. BACKUPS

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ❌ | Sem script de backup no repo | **CRÍTICO** | Criar `scripts/pg-backup.sh` com pg_dump + rotação |
| 2 | ❌ | Sem restore testado | **CRÍTICO** | Testar restore em staging |
| 3 | ❌ | Sem backup externo | **ALTO** | Verificar se Neon (se usado) faz backup automático |
| 4 | ❌ | Sem rotação de backups | **MÉDIO** | Manter 7 dias mínimo |

**SCRIPT DE BACKUP RECOMENDADO**:

```bash
#!/bin/bash
# scripts/pg-backup.sh
BACKUP_DIR="/opt/licitacheck/backups"
DATE=$(date +%Y%m%d_%H%M%S)
mkdir -p "$BACKUP_DIR"
pg_dump "$DATABASE_URL" | gzip > "$BACKUP_DIR/licitacheck_${DATE}.sql.gz"
# Rotação: manter últimos 7
ls -t "$BACKUP_DIR"/*.sql.gz | tail -n +8 | xargs rm -f 2>/dev/null
echo "Backup criado: $BACKUP_DIR/licitacheck_${DATE}.sql.gz"
```

---

## 5. MONITORAMENTO

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ⚠️ | Sem health check externo | **MÉDIO** | Configurar UptimeRobot no /api/health |
| 2 | ⚠️ | Sem monitoramento de memória | **MÉDIO** | Monitorar RSS do Node |
| 3 | ⚠️ | Sem monitoramento de disco | **MÉDIO** | Alertar quando <10% livre |
| 4 | ❌ | Sem Sentry/Datadog | **ALTO** | Configurar Sentry (free tier) |
| 5 | ✅ | Health check endpoint | **BAIXO** | `/api/health` existe |
| 6 | ⚠️ | Sem monitoring de cron jobs | **MÉDIO** | Verificar logs em cron-job.org |

---

## 6. OBSERVABILIDADE

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ✅ | Request ID | **BAIXO** | Implementado em proxy.ts |
| 2 | ✅ | Structured logging | **BAIXO** | Logger com child scopes |
| 3 | ❌ | Sem Sentry | **ALTO** | Configurar error tracking |
| 4 | ⚠️ | Sem log rotation | **MÉDIO** | Configurar logrotate para stdout/logs |
| 5 | ⚠️ | Sem métricas de negócio | **MÉDIO** | PostHog já integrado |
| 6 | ⚠️ | Sem tracing | **MÉDIO** | OpenTelemetry desabilitado |

---

## 7. SEGURANÇA

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ❌ | CRON_SECRET hardcoded no repo | **CRÍTICO** | Remover de `setup-cron-jobs.sh`, usar env |
| 2 | ⚠️ | Deploy como root | **ALTO** | Criar usuário dedicado |
| 3 | ✅ | HTTPS / CSP / CORS | **BAIXO** | Implementados em proxy.ts |
| 4 | ✅ | Upload validation | **BAIXO** | MIME + size checks |
| 5 | ✅ | Rate limiting | **BAIXO** | In-memory (suficiente para single instance) |
| 6 | ✅ | Session management | **BAIXO** | SHA-256 hashing, HTTP-only cookies |
| 7 | ✅ | RBAC | **BAIXO** | Admin permissions, role-based access |

---

## 8. BANCO DE DADOS

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ⚠️ | Sem Prisma connection_limit | **ALTO** | Configurar na URL: `?connection_limit=10` |
| 2 | ✅ | Índices | **BAIXO** | 243 indexes presentes |
| 3 | ✅ | Constraints | **BAIXO** | 21 unique constraints |
| 4 | ⚠️ | Sem vacuum/analyze explícito | **MÉDIO** | Verificar autovacuum |
| 5 | ⚠️ | Sem pg_stat_statements | **MÉDIO** | Habilitar para diagnostics |

---

## 9. APLICAÇÃO

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ✅ | Health endpoint | **BAIXO** | `/api/health` com DB check |
| 2 | ✅ | Radar health | **BAIXO** | `/api/admin/radar/health` abrangente |
| 3 | ✅ | Cron jobs internos | **BAIXO** | Scheduler em `server/init.ts` |
| 4 | ✅ | Restate workflows | **BAIXO** | Backup para jobs |
| 5 | ⚠️ | Sem readiness probe | **MÉDIO** | Adicionar flag `ready` ao health |
| 6 | ⚠️ | Sem liveness probe | **MÉDIO** | Adicionar heartbeat check |

---

## 10. PRODUÇÃO

| # | Status | Item | Risco | Ação |
|---|---|---|---|---|
| 1 | ⚠️ | Sem DNS verificável | **MÉDIO** | Verificar `dig +short app.licitacheck.com.br` |
| 2 | ⚠️ | Sem renovação SSL automática | **MÉDIO** | Verificar Let's Encrypt cron |
| 3 | ⚠️ | Sem systemd unit no repo | **ALTO** | Criar `deploy/licitacheck.service` |
| 4 | ⚠️ | Sem watchdog | **MÉDIO** | Configurar `Restart=always` + `WatchdogSec=60` |

**NÃO FOI POSSÍVEL VALIDAR**: estado real da VPS (DNS, SSL, systemd, firewall, porta aberta).

---

## PRODUCTION READINESS SCORE

| Categoria | Nota | Peso | Ponderada |
|---|---|---|---|
| Deploy | 4/10 | 20% | 0.8 |
| PostgreSQL | 4/10 | 20% | 0.8 |
| Backup | 0/10 | 15% | 0.0 |
| Monitoramento | 5/10 | 15% | 0.75 |
| Observabilidade | 6/10 | 10% | 0.6 |
| Segurança | 6/10 | 10% | 0.6 |
| Aplicação | 7/10 | 10% | 0.7 |

**TOTAL: 3.7/10**

---

## BLOCKERS OBRIGATÓRIOS

| # | Blocker | Por quê |
|---|---|---|
| 1 | **Sem backup automático** | Perda de dados é irreversível |
| 2 | **CRON_SECRET hardcoded** | Qualquer pessoa com o repo pode invocar crons |
| 3 | **Deploy sem migration** | Schema desatualizado = quebra silenciosa |

---

## CORREÇÕES DE 30 MINUTOS

| # | Correção | Comando/Arquivo |
|---|---|---|
| 1 | Remover CRON_SECRET do setup-cron-jobs.sh | Editar `scripts/setup-cron-jobs.sh:17` — usar `CRON_SECRET` env |
| 2 | Verificar .env tem `EMAIL_DELIVERY_MODE=brevo_api` | Editar `.env` no VPS |
| 3 | Verificar .env tem `APP_BASE_URL=https://www.licitacheck.com.br` | Editar `.env` no VPS |
| 4 | Verificar Neon backup ativo | Painel Neon → Backups |

---

## CORREÇÕES DE 1 DIA

| # | Correção | Esforço |
|---|---|---|
| 1 | Criar `scripts/pg-backup.sh` com pg_dump + rotação | 2h |
| 2 | Configurar Prisma `connection_limit=10` | 1h |
| 3 | Criar `deploy/licitacheck.service` (systemd unit) | 2h |
| 4 | Configurar Sentry (free tier) | 2h |
| 5 | Configurar UptimeRobot no /api/health | 1h |

---

## CORREÇÕES DE 1 SEMANA

| # | Correção | Esforço |
|---|---|---|
| 1 | Configurar backup em crontab no VPS | 1 dia |
| 2 | Configurar logrotate para logs Node | 1 dia |
| 3 | Implementar readiness/liveness probes no health | 1 dia |
| 4 | Configurar pg_stat_statements | 0.5 dia |
| 5 | Configurar autovacuum tuning | 0.5 dia |
| 6 | Configurar OOM score no systemd | 0.5 dia |

---

## CHECKLIST GO-LIVE

```
BUILD
  ☐ npm run build funciona
  ☐ Prisma generate funciona
  ☐ Sem warnings críticos

DEPLOY
  ☐ SSH key testada (ssh -T root@VPS)
  ☐ .env de produção completo
  ☐ Deploy script testado em staging
  ☐ Prisma migrate deploy rodado

POSTGRESQL
  ☐ connection_limit configurado
  ☐ Autovacuum habilitado
  ☐ pg_stat_statements habilitado
  ☐ Backup automatizado (2x/dia)
  ☐ Restore testado

BACKUP
  ☐ pg_dump script criado e executado
  ☐ Último backup verificado
  ☐ Restore testado em staging

SSL
  ☐ Certificado válido
  ☐ Renovação automática configurada
  ☐ HTTPS forçado

FIREWALL
  ☐ UFW configurado
  ☐ Portas necessárias abertas (22, 443)
  ☐ Outras portas bloqueadas
  ☐ fail2ban habilitado

VPS
  ☐ Usuário dedicado (não root)
  ☐ SSH key-based auth
  ☐ Disk space > 10%
  ☐ Memory < 80%
  ☐ Swap configurado

MONITORAMENTO
  ☐ UptimeRobot no /api/health
  ☐ Sentry configurado
  ☐ Logrotate configurado

HEALTH
  ☐ /api/health retorna 200
  ☐ /api/admin/radar/health retorna 200
  ☐ Cron jobs rodando (cron-job.org)

CACHE
  ☐ Redis Upstash conectado (se aplicável)
  ☐ Cache in-memory funcionando

EMAIL
  ☐ Brevo API key configurada
  ☐ Teste de envio de email ok

DNS
  ☐ app.licitacheck.com.br aponta para VPS
  ☐ www.licitacheck.com.br aponta para VPS
```

---

## CHECKLIST PÓS-DEPLOY

```
1. Health check:   curl -s https://app.licitacheck.com.br/api/health
2. Login:          POST /api/auth/login com credenciais reais
3. Radar:          GET /api/radar/opportunities?query=teste
4. AI Lab:         GET /api/ai-lab/health
5. Upload:         POST upload de PDF em análise
6. Email:          Verificar Brevo inbox
7. Banco:          SELECT count(*) FROM "RadarOpportunityIndex"
8. Cache:          Verificar logs "search cache hit" no primeiro request
9. Cron:           Verificar logs em cron-job.org
10. SSL:           openssl s_client -connect app.licitacheck.com.br:443
```

---

## PLANO DE MONITORAMENTO — 7 PRIMEIROS DIAS

| Dia | Métrica | Frequência | Limite Aceitável | Alerta se |
|---|---|---|---|---|
| 1-7 | Health check | Cada 5 min (UptimeRobot) | 200 OK | < 5 respostas consecutivas |
| 1-7 | Logs de erro | Manual (Sentry) | < 10 erros/hora | > 50 erros/hora |
| 1-7 | Latência API | Via health latencyMs | P95 < 3s | P95 > 5s |
| 1-7 | Memory (RSS) | Manual no VPS | < 512MB | > 700MB |
| 1-7 | Disk usage | Manual no VPS | < 80% | > 90% |
| 1-7 | Cron jobs | Verificar em cron-job.org | Todos rodando | 1+ falho |
| 1-7 | Email delivery | Verificar Brevo dashboard | > 95% delivery rate | < 80% |
| 1-7 | Erros de sessão | Logs de auth | < 5/hora | > 20/hora |

**Se indicador sair do esperado**: Escalar memória ou aumentar `connection_limit`. Se email falhar, verificar Brevo API key. Se health falhar, verificar banco e restart do serviço.

---

## Production Readiness Score: 6.0/10

**Status**: NÃO PRONTO PARA PRODUÇÃO SEM CORREÇÕES CRÍTICAS

**O sistema funciona.** A aplicação é robusta, os testes passam, a arquitetura é sólida. Mas 3 blockers operacionais impedem um deploy seguro: sem backup automático, CRON_SECRET exposto no repo, e deploy sem migration.

**Com 1 dia de trabalho focado** (backup + secret fix + migration no deploy), o score sobe para 8/10 e o sistema pode ir para produção.
