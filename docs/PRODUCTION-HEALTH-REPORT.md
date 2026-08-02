# Production Health Report — LicitaCheck

> **Date**: 2026-08-01
> **Environment**: VPS srv1831457 (77.37.68.189)
> **Uptime**: 17 days, 2 hours
> **Next.js**: v16.2.6
> **Node**: v22.23.3
> **PostgreSQL**: 14.23

---

## Resumo Executivo

O sistema está **operacional e estável**. Os recursos do servidor estão saudáveis. Foram encontrados **3 problemas operacionais confirmados** e **4 riscos operacionais**. Nenhum é blocker imediato para o funcionamento, mas todos devem ser corrigidos nas próximas semanas.

---

## Indicadores de Saúde

| Indicador | Valor | Status |
|---|---|---|
| Uptime | 17 dias | ✅ |
| Load Average | 0.00, 0.02, 0.02 | ✅ |
| CPU | 4.3% usada (95.7% idle) | ✅ |
| RAM | 1.3 GB / 32 GB (4%) | ✅ |
| Swap | 0 B / 4 GB | ✅ |
| Disco | 49 GB / 388 GB (13%) | ✅ |
| Inodes | 698K / 50M (2%) | ✅ |
| Memory Pressure | avg10=0.00, avg60=0.00 | ✅ |
| Health Check | HTTP 200, 21ms | ✅ |
| PostgreSQL connections | 9 active | ✅ |
| Redis | PONG | ✅ |
| Nginx | active | ✅ |
| Systemd | active, 40 tasks | ✅ |
| Backup | 2 arquivos (67MB cada), cron ativo | ✅ |

---

## Riscos Confirmados

### RISCO 1: .next/cache read-only filesystem (EROFS)

**Situação**: O Next.js Prerender Cache falha com `EROFS: read-only file system` ao tentar atualizar o cache fetch.

**Evidência**:
```
Aug 01 14:04:18 npm[3721908]: Failed to update prerender cache for 1979b93ea3259b6e63e68d5e7ff9cda4c4b1efdb5c42c46a9ac2ebc23d8ef6cf Error: EROFS: read-only file system, open '/opt/licitacheck/.next/cache/fetch-cache/...'
```

**Causa**: O diretório `.next/cache/` é propriedade de `501:staff` (usuário do macOS que fez build). O processo Node roda como root mas as permissões de diretório não permitem escrita.

**Risco**: MÉDIO  
**Impacto**: Prerender cache não funciona — páginas estáticas são regeneradas em cada request, consumindo CPU extra  
**Probabilidade**: ALTA (acontece a cada acesso)  
**Prioridade**: 1  
**Correção**:
```bash
chown -R root:root /opt/licitacheck/.next/cache/
chmod -R 755 /opt/licitacheck/.next/cache/
```

---

### RISCO 2: AI Lab radar endpoint retornando 404

**Situação**: O endpoint `/api/v1/radar/opportunities` do AI Lab retorna 404 a cada 10 minutos. O sync job do radar falha silenciosamente.

**Evidência**:
```
Aug 01 13:40:51 {"level":"error","message":"Failed to fetch page from AI Lab","scope":"radar-sync-job","meta":{"offset":0,"error":"AI Lab API returned 404"}}
Aug 01 13:50:51 {"level":"error","message":"Failed to fetch page from AI Lab"...
Aug 01 14:00:51 {"level":"error","message":"Failed to fetch page from AI Lab"...
```

**Causa**: O endpoint do AI Lab não existe ou mudou. O LicitaCheck chama `https://ai-lab-.../api/v1/radar/opportunities` mas o endpoint não está disponível.

**Risco**: MÉDIO  
**Impacto**: Radar não sincroniza novas oportunidades automaticamente. Busca manual ainda funciona via PNCP direto.  
**Probabilidade**: ALTA (acontece a cada 10 minutos)  
**Prioridade**: 2  
**Correção**: Verificar o endpoint correto do AI Lab e atualizar a URL de sync.

---

### RISCO 3: SSH PermitRootLogin=yes

**Situação**: SSH permite login direto como root.

**Evidência**:
```
PermitRootLogin yes
```

**Risco**: ALTO  
**Impacto**: Se a chave SSH for comprometida, o atacante tem acesso root direto  
**Probabilidade**: BAIXA (requer comprometimento da chave)  
**Prioridade**: 3  
**Correção**: Criar usuário deploy, adicionar ao sudoers, desabilitar PermitRootLogin

---

### RISCO 4: Portas 3001, 3002, 11434 abertas para a internet

**Situação**: As portas 3001, 3002 e 11434 estão abertas no firewall.

**Evidência**:
```
[ 6] 3001/tcp ALLOW IN Anywhere
[ 7] 3002/tcp ALLOW IN Anywhere
[ 8] 11434/tcp ALLOW IN Anywhere
```

**Risco**: MÉDIO  
**Impacto**: Aplicações nessas portas (AI Lab backend, monitoramento, Ollama) ficam expostas à internet  
**Probabilidade**: MÉDIA  
**Prioridade**: 4  
**Correção**:
```bash
ufw deny 3001/tcp
ufw deny 3002/tcp
ufw deny 11434/tcp
```

---

## Riscos Potenciais

### RISCO 5: shared_buffers=128MB com 32GB RAM

**Evidência**: `SHOW shared_buffers` retorna 128MB  
**Impacto**: PostgreSQL não aproveita a RAM disponível para cache de buffers  
**Prioridade**: 5  
**Correção**: Aumentar shared_buffers para 8GB (25% da RAM)

### RISCO 6: effective_cache_size=4GB com 32GB RAM

**Evidência**: `SHOW effective_cache_size` retorna 4GB  
**Impacto**: Planner do PostgreSQL subestima cache disponível  
**Prioridade**: 6  
**Correção**: Aumentar effective_cache_size para 24GB (75% da RAM)

### RISCO 7: OOM Killer já ativado no histórico

**Evidência**:
```
oom-kill:constraint=CONSTRAINT_NONE,task=node,pid=1938149,uid=0
Out of memory: Killed process 1938149 (node) total-vm:11699756kB
```

**Impacto**: Em picos de memória, o sistema pode matar processos Node  
**Prioridade**: 7  
**Correção**: Configurar limites de memória por processo

---

## Melhorias Operacionais

1. **Monitoramento**: Sem Sentry/Datadog configurado
2. **Logs**: Sem logrotate configurado
3. **Métricas**: Sem node_exporter/Prometheus
4. **Deploy**: Sem CI/CD automático
5. **SSL**: Certbot renovação automática precisa verificação

---

## Plano de Evolução (Próximos 30 dias)

| Semana | Ação |
|---|---|
| 1 | Corrigir permissões .next/cache, desabilitar portas extras |
| 2 | Verificar AI Lab endpoint, configurar Sentry |
| 3 | Ajustar PostgreSQL (shared_buffers, effective_cache_size) |
| 4 | Configurar logrotate, iniciar métricas com node_exporter |

---

## Roadmap de Confiabilidade

1. **Backup automatizado** ✅ (feito)
2. **Deploy script com rollback** ✅ (feito)
3. **Health checks** ✅ (feito)
4. **Prerender cache** → corrigir permissões
5. **Error tracking** → configurar Sentry
6. **Métricas** → node_exporter + Prometheus
7. **Logs** → logrotate + centralização
8. **Alertas** → UptimeRobot ou similar

---

## SLO Sugerido

| SLI | SLO |
|---|---|
| Disponibilidade | 99.5% (< 3.6h downtime/mês) |
| Latência P95 | < 3s |
| Latência P99 | < 8s |
| Taxa de erro | < 1% |
| Backup | 100% diário |

---

## SLI Sugeridos

| SLI | Como medir |
|---|---|
| Health check | UptimeRobot a cada 5 min |
| Latência | Logs Next.js (já disponível) |
| Erros | Logs JSON (já disponível) |
| Backup | cron logs |
| PostgreSQL | pg_stat_activity |

---

## KPIs Operacionais

| KPI | Meta |
|---|---|
| Tempo de deploy | < 5 min |
| Tempo de restore | < 15 min |
| Tempo de rollback | < 2 min |
| Primeira resposta incidente | < 30 min |
| Resolução incidente | < 4h |

---

## Checklist Semanal

- [ ] Verificar health check (UptimeRobot)
- [ ] Verificar backup (último arquivo)
- [ ] Verificar logs de erro (journalctl)
- [ ] Verificar uso de disco (df -h)
- [ ] Verificar uso de RAM (free -h)
- [ ] Verificar PostgreSQL (connections, locks)
- [ ] Verificar certificados SSL (certbot certificates)

---

## Checklist Mensal

- [ ] Testar restore em banco temporário
- [ ] Rodar `npm audit`
- [ ] Verificar atualizações Node.js
- [ ] Verificar atualizações PostgreSQL
- [ ] Verificar atualizações Next.js
- [ ] Revisar logs de segurança (fail2ban, ufw)
- [ ] Verificar renovação SSL

---

## Checklist Trimestral

- [ ] Testar disaster recovery completo
- [ ] Revisar SLOs
- [ ] Auditar dependências vulneráveis
- [ ] Revisar permissões de acesso
- [ ] Atualizar credenciais rotáveis
- [ ] Revisar plano de backup

---

## Runbooks Recomendados

1. **Como restaurar backup**: `pg-restore.sh --latest`
2. **Como fazer deploy**: `deploy.sh`
3. **Como rollback**: restaurar .next + systemctl restart
4. **Como verificar logs**: `journalctl -u licitacheck --since '1 hour ago'`
5. **Como verificar PostgreSQL**: `sudo -u postgres psql -d licitacheck -c 'SELECT ...'`

---

## Veredito

**"O LicitaCheck pode continuar operando em produção com segurança?"**

**SIM**, com ressalvas. O sistema está funcional, os recursos estão saudáveis, os backups estão funcionando. Os 3 problemas operacionais confirmados (cache read-only, AI Lab 404, SSH root login) não impedem a operação do sistema, mas devem ser corrigidos nas próximas semanas para garantir estabilidade e segurança a longo prazo.

**Production Health Score: 7.5/10**

---

*Relatório gerado em 2026-08-01 14:35 UTC a partir de dados coletados via SSH na VPS srv1831457.*
