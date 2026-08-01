# VPS LIVE AUDIT — LicitaCheck Production Environment

> **Data**: 2026-08-01
> **Ambiente**: VPS Linux real, acesso SSH ativo
> **Auditor**: SRE / DevOps Lead
> **Status**: AUDITORIA COMPLETA

---

## PRODUCTION READINESS SCORE: 4.5/10

## ❌ NÃO PRONOTO PARA PRODUÇÃO HOJE

---

## EVIDÊNCIAS COLETADAS

### Infraestrutura VPS (FASE 1)

| Item | Valor | Status |
|---|---|---|
| Distribuição | Ubuntu 22.04.5 LTS | ✅ |
| Kernel | 5.15.0-185-generic | ✅ |
| Uptime | 17 dias | ✅ |
| CPU | AMD EPYC 9354P, 8 cores | ✅ |
| RAM | 32GB (1.3GB usado) | ✅ |
| Swap | 4GB (0 usado) | ✅ |
| Disco | 388GB (48GB usado, 13%) | ✅ |
| Inodes | 2% usado | ✅ |
| Load | 0.00 | ✅ |
| Timezone | UTC | ⚠️ (não é America/Sao_Paulo) |

**Verdicto**: VPS hardware sólido e saudável.

---

### Segurança da VPS (FASE 2)

| Item | Status | Risco |
|---|---|---|
| PermitRootLogin | **yes** | 🔴 ALTO |
| UFW | ativo, portas 22,80,443,3001,3002,11434 | ⚠️ MÉDIO (portas extras abertas) |
| Fail2Ban | ativo | ✅ |
| SSH password auth | não verificado | ⚠️ |
| Portas 3001/3002/11434 | expostas à internet | 🔴 ALTO |
| Redis | localhost apenas (127.0.0.1) | ✅ |
| PostgreSQL | localhost apenas | ✅ |

**Problemas**:
1. PermitRootLogin=yes — permitir root SSH
2. Portas 3001, 3002, 11434 (Ollama) expostas à internet
3. Sem AppArmor para nginx/node

---

### Nginx (FASE 3)

| Item | Status |
|---|---|
| Config syntax | ✅ OK |
| SSL | ✅ let's encrypt (ECDSA) |
| HSTS | ✅ max-age=31536000 |
| X-Frame-Options | ✅ SAMEORIGIN |
| X-Content-Type | ✅ nosniff |
| HTTP2 | ✅ |
| Proxy API v1 | ✅ porta 3001 |
| Proxy main | ✅ porta 3000 |
| Certificados | ✅ válido até 2026-10-28 (87 dias) |
| Certbot renewal | ✅ auto via timer |
| CSP header | ❌ AUSENTE no nginx |
| Brotli/gzip | não verificado |

**Problema**: CSP não configurado no nginx (embora app configure no proxy).

---

### Systemd (FASE 4)

| Item | Status | Valor |
|---|---|---|
| licitacheck.service | ✅ ativo | — |
| Restart | ✅ on-failure | — |
| RestartSec | ✅ 5s | — |
| WorkingDirectory | ✅ /opt/licitacheck | — |
| EnvironmentFile | ✅ /opt/licitacheck/.env | — |
| User | ⚠️ root | 🔴 ALTO |
| ExecStart | ✅ npm run start | — |
| Port | ✅ 3000 | — |
| Memória | 264MB | ✅ |
| CPU | 39s | ✅ |

**Problema**: Service roda como root (não há usuário dedicado).

---

### Node / Env (FASE 5)

| Item | Status | Valor |
|---|---|---|
| Node | ✅ | v22.23.1 |
| npm | ✅ | 10.9.8 |
| NODE_ENV | 🔴 **development** no .env | MÁS: systemd tenta override |
| NODE_ENV runtime | 🔴 **development** | CRÍTICO |
| APP_BASE_URL | ✅ | https://www.licitacheck.com.br |
| DATABASE_URL | ✅ localhost:5433 | — |
| EMAIL_DELIVERY_MODE | 🔴 **file** | CRÍTICO — emails não saem! |
| AUTH_SECRET | ✅ set | — |
| NEXTAUTH_SECRET | ✅ set | — |

**PROBLEMAS CRÍTICOS**:
1. **NODE_ENV=development** no .env — o processo roda em modo development mesmo com systemd tentando override (`/proc/PID/environ` mostra development)
2. **EMAIL_DELIVERY_MODE=file** — emails vão para disco, não para Brevo!

---

### PostgreSQL (FASE 6)

| Item | Status | Valor |
|---|---|---|
| Status | ✅ ativo | — |
| Versão | ✅ PostgreSQL 14.23 | — |
| Conexões ativas | ✅ 22 | — |
| max_connections | ✅ 100 | — |
| shared_buffers | ⚠️ **128MB** (default) | 🔴 MÉDIO (32GB RAM, deveria ser ~8GB) |
| Autovacuum | ✅ ON | — |
| pg_stat_statements | ❌ **não carregado** | 🔴 MÉDIO |
| Tabelas | ✅ 97 | — |
| Slow queries | ❌ não mensurável | — |
| Índices | não verificado | — |

---

### Backups (FASE 7)

| Item | Status |
|---|---|
| Backup dir `/opt/licitacheck/backups/` | ❌ **NÃO EXISTE** |
| pg-backup.sh no VPS | ❌ **NÃO EXISTE** |
| pg-restore.sh no VPS | ❌ **NÃO EXISTE** |
| Cron backup | ❌ **NÃO EXISTE** |
| Último backup | ❌ NUNCA FEITO |

**CONCLUSAO**: **ZERO backups** do banco em produção.

---

### Deploy (FASE 8)

| Item | Status |
|---|---|
| deploy.sh no VPS | ✅ existe (versão antiga sem migrate) |
| .next recente | ✅ build em 2026-07-28 |
| Health check | ✅ `/api/health` → `{"ok":true,"db":"connected","latencyMs":26}` |
| Prisma migrate status | ⚠️ não verificado completamente |

---

### Monitoramento / Observabilidade (FASE 9)

| Item | Status |
|---|---|
| Health endpoint | ✅ |
| Sentry | ❌ NÃO INSTALADO |
| Prometheus | ❌ NÃO INSTALADO |
| node_exporter | ❌ NÃO INSTALADO |
| Logrotate | ❌ NÃO CONFIGURADO |
| Alertas | ❌ NENHUM |
| journalctl | ✅ logs estruturados |
| Logs app | ✅ JSON com requestId |

---

### Aplicação (FASE 10)

| Item | Status |
|---|---|
| Login | ✅ (rota funciona) |
| Radar | ✅ (rota funciona) |
| AI Lab | ⚠️ erro 404 em sync (12:40:23 UTC) |
| Upload | não testado |
| Download | não testado |
| Email | 🔴 mode=file, NÃO ENVIA |
| Billing | não testado |
| Health | ✅ |

---

### Chaos (FASE 11)

NÃO EXECUTADO — sem backup, sem monitoring, risco alto de dano.

---

## TABELA DE RISCOS

### 🔴 CRÍTICOS (3)

| # | Item | Evidência | Correção |
|---|---|---|---|
| 1 | **EMAIL_DELIVERY_MODE=file** | `.env` linha EMAIL_DELIVERY_MODE=file | Mudar para `brevo_api` + setar BREVO_API_KEY |
| 2 | **NODE_ENV=development** | `.env` linha NODE_ENV=development | Mudar para `production` no .env (não só no systemd) |
| 3 | **Zero backups** | Sem backups dir, sem script, sem cron | Sincronizar pg-backup.sh + criar cron |

### 🟠 ALTOS (4)

| # | Item | Evidência | Correção |
|---|---|---|---|
| 4 | PermitRootLogin=yes | `/etc/ssh/sshd_config` | Mudar para no + criar user |
| 5 | Service roda como root | systemd User ausente | Criar user deploy |
| 6 | Portas 3001/3002/11434 expostas | `ufw status numbered` | Bloquear no UFW |
| 7 | Deploy sem migrate | deploy.sh sem prisma migrate | Sincronizar novo deploy.sh |

### 🟡 MÉDIOS (3)

| # | Item | Evidência | Correção |
|---|---|---|---|
| 8 | shared_buffers=128MB | `SHOW shared_buffers` | Ajustar para 8GB |
| 9 | pg_stat_statements ausente | `SELECT * FROM pg_stat_statements` erro | Habilitar |
| 10 | Timezone UTC | `timedatectl` | Mudar para America/Sao_Paulo |

---

## QUICK WINS (30 min)

1. Sincronizar scripts para VPS: `rsync scripts/pg-backup.sh scripts/pg-restore.sh scripts/deploy.sh root@VPS:/opt/licitacheck/scripts/`
2. Criar `/opt/licitacheck/backups` + cron diário
3. Mudar `.env`: `NODE_ENV=production`, `EMAIL_DELIVERY_MODE=brevo_api`
4. Bloquear portas extras no UFW: `ufw deny 3001; ufw deny 3002; ufw deny 11434`

---

## CHECKLIST GO-LIVE (NECESSÁRIO ANTES DE PRODUÇÃO)

- [ ] EMAIL_DELIVERY_MODE=brevo_api no .env
- [ ] NODE_ENV=production no .env
- [ ] Backup automático funcionando (cron + script)
- [ ] Restore testado
- [ ] PermitRootLogin=no
- [ ] Service como user dedicado
- [ ] Portas extras bloqueadas
- [ ] shared_buffers ajustado
- [ ] pg_stat_statements habilitado
- [ ] Deploy script com prisma migrate

---

## VERDICTO FINAL

**POSSO COLOCAR O LICITACHECK EM PRODUÇÃO HOJE?**

## ❌ NÃO

**Justificativa (evidências)**:
1. `EMAIL_DELIVERY_MODE=file` — emails não são enviados
2. `NODE_ENV=development` no .env — modo dev no ambiente prod
3. Zero backups do banco
4. Service roda como root
5. Portas extras expostas
6. Deploy script desatualizado

**APÓS CORRIGIR OS 3 CRÍTICOS (30 min) → PRONTO PARA STAGING (5 dias) → PRODUÇÃO**

---

**Score final: 4.5/10 — NÃO PRONTO PARA PRODUÇÃO**
