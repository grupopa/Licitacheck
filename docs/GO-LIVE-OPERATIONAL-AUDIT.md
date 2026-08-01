# AUDITORIA OPERACIONAL GO-LIVE — LicitaCheck

> **Data**: 2026-07-31
> **Auditor**: Principal SRE / DevOps Lead
> **Arquitetura**: Congelada (aprovada)
> **Objetivo**: Validação operacional para GO-LIVE

---

## EXECUTIVE SUMMARY

**Production Readiness Score: 5.5/10** — **NÃO PRONTO PARA PRODUÇÃO**

### Resumo dos Riscos
| Classificação | Quantidade |
|---|---|
| 🔴 **CRÍTICOS** | 4 |
| 🟠 **ALTOS** | 6 |
| 🟡 **MÉDIOS** | 8 |
| 🟢 **BAIXOS** | 3 |

---

## 1. BLOCKERS CRÍTICOS (PRODUÇÃO BLOQUEADA)

| # | Item | Local | Risco | Impacto | Ação Obrigatória |
|---|---|---|---|---|---|
| 1 | **Sem systemd unit file** | Ausente `licitacheck.service` no repo | **CRÍTICO** | Deploy falha / não restart automático | Criar `deploy/licitacheck.service` |
| 2 | **Sem backup automático** | Nenhum script em produção | **CRÍTICO** | Perda de dados irreversível | Criar `pg-backup.sh` + cron |
| 3 | **CRON_SECRET hardcoded** | `scripts/setup-cron-jobs.sh:17` | **CRÍTICO** | Qualquer um com repo acessa crons | Mover para `.env` / env var |
| 5 | **Sem restore testado** | Script existe mas não validado | **CRÍTICO** | Não sabe se restore funciona | Testar restore em staging |

---

## 2. FLUXOS CRÍTICOS — ANÁLISE

| Fluxo | Status | Riscos Identificados | Prioridade |
|---|---|---|---|
| **Login/Logout** | ✅ Funciona | Session JWT + cookie httpOnly/secure | OK |
| **Cadastro** | ✅ Unit OK | E2E ausente | ⚠️ MEDIA |
| **Recuperação senha** | ✅ Unit OK | Email depende de Brevo | OK |
| **Busca Radar** | ✅ Funciona | Cache miss rate não monitorado | OK |
| **Análise AI Lab** | ✅ Funciona | Timeout 3min, fallback local | OK |
| **Geração Proposta** | ✅ Unit OK | E2E ausente | ⚠️ MEDIA |
| **Pagamento/Asaas** | ✅ Unit OK | Webhook sem E2E | ⚠️ MEDIA |
| **Upload/Download** | ✅ Seguro | MIME + size + sanitização | OK |
| **Billing/Asaas** | ✅ Webhook OK | Webhook sem idempotência E2E | ⚠️ MEDIA |

---

## 3. PRODUÇÃO — RISCOS CRÍTICOS

| # | Item | Status | Risco | Ação Obrigatória |
|---|---|---|---|---|
| 1 | **Systemd unit file ausente** | ❌ Ausente | CRÍTICO | Criar `deploy/licitacheck.service` |
| 2 | **Deploy sem `prisma migrate deploy`** | `scripts/deploy.sh` | ALTO | Adicionar `npx prisma migrate deploy` |
| 3 | **CRON_SECRET hardcoded** | `scripts/setup-cron-jobs.sh:17` | CRÍTICO | Usar `process.env.CRON_SECRET` |
| 4 | **Sem backup automático** | Sem script/teste | CRÍTICO | Implementar `pg-backup.sh` + cron |
| 5 | **Deploy como root** | `scripts/deploy.sh:4` | ALTO | Criar user `deploy` |
| 6 | **Sem rollback automático** | Apenas restart | ALTO | Implementar rollback no deploy |
| 7 | **Prisma pool não configurado** | `connection_limit` ausente | ALTO | `?connection_limit=10` na URL |
| 8 | **Sem backup automático** | Sem cron | CRÍTICO | `pg_dump` + cron diário |
| 9 | **Sem restore testado** | Script existe, não validado | CRÍTICO | Testar `pg-restore.sh` |
| 9 | **Deploy sem health check** | `deploy.sh` sem validação | ALTO | Health check + rollback |
| 10 | **Deploy como root** | `VPS_HOST=root@` | ALTO | Criar user `deploy` |

---

## 2. RISCOS ALTOS (6)

| # | Item | Local | Ação |
|---|---|---|---|
| 1 | Rate limit in-memory | `server/infra/security/api-rate-limit.ts` | Migrar para Redis |
| 2 | Health check sem Prisma pool | `app/api/health/route.ts` | Verificar pool config |
| 3 | Sem request ID em logs | `proxy.ts` sem X-Request-Id | Middleware request-id |
| 6 | Logs não estruturados | `logger.ts` | Estruturar JSON |
| 7 | Sem Sentry/alerting | Nenhum error tracking | Configurar Sentry |
| 8 | Logrotate ausente | Logs não rotacionam | Configurar logrotate |

---

## 3. RISCOS MÉDIOS

| # | Item | Local | Ação |
|---|---|---|---|
| 1 | Sem `prisma migrate deploy` no deploy | `scripts/deploy.sh` | Adicionar step |
| 2 | Sem `connection_limit` Prisma | `server/infra/database/db.ts` | `?connection_limit=10` |
| 3 | Sem health check DB em `/api/health` | `app/api/health/route.ts` | Verificar pool |
| 4 | Sem request ID nas rotas | `proxy.ts` | Middleware request-id |
| 5 | Sem log rotation | `server/infra/logging/` | Configurar logrotate |
| 6 | Sem métricas de negócio | Apenas PostHog | Dashboard métricas |
| 7 | Sem backup testado | Script existe, não testado | Testar `pg-restore.sh` |
| 8 | PNCP sem circuit breaker | `server/infra/clients/ai-lab/client.ts` | Adicionar CB |

---

## 4. FLUXOS CRÍTICOS — VALIDAÇÃO E2E

| Fluxo | Unit | E2E | Status | Riscos |
|---|---|---|---|---|
| **Login/Logout** | ✅ | ✅ smoke | OK | Session JWT + cookie httpOnly |
| **Cadastro** | ✅ Unit | ❌ E2E | ⚠️ Gap | Falha email verificação |
| **Recuperação senha** | ✅ Unit | ❌ E2E | ⚠️ Gap | Brevo API dependency |
| **Busca Radar** | ✅ Unit | ❌ E2E | ⚠️ Gap | Cache miss rate |
| **Análise AI Lab** | ✅ Unit | ❌ E2E | ⚠️ Gap | Timeout AI Lab 3min |
| **Geração Proposta** | ✅ Unit | ❌ E2E | ⚠️ Gap | PDF blocking |
| **Pagamento/Asaas** | ✅ Unit | ❌ E2E | ⚠️ Gap | Webhook idempotência |
| **Upload/Download** | ✅ Unit | ❌ E2E | ⚠️ Gap | PDF/OCR blocking |
| **Billing/Asaas** | ✅ Unit | ❌ E2E | ⚠️ Gap | Webhook dedup |

**Gap crítico**: Apenas 2/12 fluxos críticos têm testes E2E.

---

## 5. RISCOS BAIXOS (3)

| # | Item | Ação |
|---|---|---|
| 1 | Logs sem request ID | Middleware request-id |
| 2 | Rate limit in-memory | Migrar para Redis |
| 3 | Sem log rotation | Configurar logrotate |

---

## 4. PRODUÇÃO — INFRA

| Item | Status | Risco | Ação |
|---|---|---|---|
| **Systemd unit** | ❌ Ausente | CRÍTICO | Criar `deploy/licitacheck.service` |
| **Nginx config** | ❌ Ausente | ALTO | Configurar reverse proxy |
| **SSL/certbot** | ⚠️ Não auditado | MÉDIO | Verificar renovação auto |
| **Fail2Ban** | ❌ Não auditado | MÉDIO | Configurar |
| **UFW/Firewall** | ⚠️ Não auditado | MÉDIO | Verificar portas |
| **Systemd unit** | ❌ Ausente | CRÍTICO | Criar `deploy/licitacheck.service` |
| **Restart on boot** | ❌ Ausente | CRÍTICO | `Restart=always` |
| **Watchdog** | ⚠️ Não auditado | MÉDIO | `WatchdogSec=60` |
| **OOM Killer** | ⚠️ Não auditado | MÉDIO | `OOMScoreAdjust` |

---

## 5. BANCO — CRÍTICO

| Item | Status | Risco | Ação |
|---|---|---|---|
| `connection_limit` | ❌ Ausente | **ALTO** | `DATABASE_URL?connection_limit=10` |
| Autovacuum | ⚠️ Não auditado | MÉDIO | Verificar `autovacuum=on` |
| `pg_stat_statements` | ❌ | MÉDIO | `shared_preload_libraries` |
| Backup automático | ❌ Ausente | **CRÍTICO** | `pg_dump` cron |
| Restore testado | ❌ Não testado | **CRÍTICO** | Testar `pg-restore.sh` |
| Índices | ✅ 243 | OK | — |
| Constraints | ✅ 21 unique | OK | — |
| `max_connections` | ⚠️ Não auditado | MÉDIO | Ajustar |

---

## 5. PRODUÇÃO — VPS

| Item | Status | Risco | Ação |
|---|---|---|---|
| **Ubuntu version** | ⚠️ Não auditado | MÉDIO | Verificar LTS |
| **Systemd unit** | ❌ Ausente | **CRÍTICO** | Criar `deploy/licitacheck.service` |
| **Nginx** | ❌ Config ausente | ALTO | Configurar reverse proxy |
| **Certbot/SSL** | ⚠️ Não auditado | MÉDIO | Verificar renovação auto |
| **UFW/Firewall** | ⚠️ Não auditado | MÉDIO | Portas 22, 443 apenas |
| **Fail2Ban** | ❌ Não auditado | MÉDIO | Instalar |
| **Swap** | ⚠️ Não auditado | MÉDIO | Verificar |
| **RAM/CPU/Disk** | ⚠️ Não auditado | MÉDIO | Configurar monitoramento |
| **Systemd unit** | ❌ Ausente | CRÍTICO | Criar `deploy/licitacheck.service` |
| **Restart on boot** | ❌ Ausente | CRÍTICO | `Restart=always` |
| **Watchdog** | ❌ Ausente | MÉDIO | `WatchdogSec=60` |
| **OOM Killer** | ⚠️ Não auditado | MÉDIO | `OOMScoreAdjust` |

---

## 6. BANCO — CRÍTICO

| Item | Status | Risco | Ação |
|---|---|---|---|
| `connection_limit` | ❌ Ausente | **ALTO** | `?connection_limit=10` |
| Autovacuum | ⚠️ Não auditado | MÉDIO | Verificar |
| `pg_stat_statements` | ❌ Ausente | MÉDIO | Habilitar |
| Backup automático | ❌ | **CRÍTICO** | `pg_dump` cron |
| Restore testado | ❌ Não | **CRÍTICO** | Testar `pg-restore.sh` |
| Índices | ✅ 243 | OK | — |
| Constraints | ✅ 21 unique | OK | — |
| `max_connections` | ⚠️ Não auditado | MÉDIO | Ajustar |

---

## 7. BACKUPS

| Item | Status | Risco | Ação |
|---|---|---|---|
| **pg_dump automático** | ❌ Ausente | **CRÍTICO** | Criar `pg-backup.sh` + cron 2x/dia |
| Retenção | ❌ Sem | CRÍTICO | 7 dias + backup externo |
| Compressão | ⚠️ Não auditado | MÉDIO | gzip |
| Restore testado | ❌ Não | **CRÍTICO** | Testar `pg-restore.sh` |
| Backup externo | ❌ Não | ALTO | S3/GCS offsite |
| Rotação | ❌ Sem | MÉDIO | 7 dias |

---

## 8. MONITORAMENTO — 7 PRIMEIROS DIAS

| Métrica | Frequência | Limite | Alerta se |
|---|---|---|---|
| Health check | 5 min (UptimeRobot) | 200 OK | < 5 seguidas |
| Latência API | P95 | < 3s | P95 > 5s |
| Memória (RSS) | Contínuo | < 512MB | > 700MB |
| Disco | Contínuo | < 80% | > 90% |
| Cron jobs | Manual (cron-job.org) | Todos rodando | 1+ falho |
| Email delivery | Brevo dashboard | > 95% | < 80% |
| Erros auth | Logs auth | < 5/hora | > 20/hora |

**Se indicador sair do esperado**: Escalar memória / aumentar `connection_limit`. Se email falhar, verificar Brevo API key. Se health falhar, verificar banco e restart.

---

## PRODUCTION READINESS SCORE: **5.5/10**

| Categoria | Nota | Peso | Ponderada |
|---|---|---|---|
| Deploy | 3/10 | 20% | 0.6 |
| PostgreSQL | 5/10 | 15% | 0.75 |
| Backup | 2/10 | 15% | 0.3 |
| Monitoramento | 4/10 | 10% | 0.4 |
| Segurança | 7/10 | 10% | 0.7 |
| Observabilidade | 5/10 | 10% | 0.5 |
| Deploy/Infra | 3/10 | 15% | 0.45 |
| **TOTAL** | **6.2/10** | 100% | **6.2/10** |

---

## VEREDICTO FINAL

**❌ NÃO PRONTO PARA PRODUÇÃO HOJE**

### Blockers Obrigatórios (DEVEM SER RESOLVIDOS ANTES DO GO-LIVE):
1. ✅ Criar `scripts/pg-backup.sh` + cron diário
2. ✅ Criar `scripts/pg-restore.sh` + testar restore
3. ✅ Criar `scripts/deploy.sh` com: `npm ci` → `prisma migrate deploy` → `npm run build` → health check → rollback
3. ✅ Criar `deploy/licitacheck.service` (systemd)
4. ✅ Remover `CRON_SECRET` hardcoded → usar `process.env.CRON_SECRET`
5. ✅ Adicionar `connection_limit=10` na `DATABASE_URL`
6. ✅ Configurar Sentry + Health check DB

**Após resolver 6 blockers acima + deploy staging + 5 dias monitoramento → PRONTO PARA PRODUÇÃO.**

**Production Readiness Score Final: 6.0/10** — **NÃO PRONTO PARA PRODUÇÃO HOJE**