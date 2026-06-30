# 🚀 Deploy LicitaCheck Fly.io - Quick Reference

**Para quando precisar de resposta rápida. Use com:**
- Claude Code
- OpenCode
- Ou qualquer outro agent

---

## 📌 TL;DR - Deploy em 5 Minutos

```bash
# Preparar
cd /Users/cristianoneto/Documents/projetos/Licitacheck
git pull origin main
npm run typecheck

# Deploy
./scripts/deploy-fly-production.sh licitacheck

# Verificar
curl https://app.licitacheck.com.br/api/health | jq
flyctl logs --app licitacheck --tail 20
```

---

## 🎯 Arquitetura Fly.io

| App | Region | vCPU | RAM | URL | Status |
|-----|--------|------|-----|-----|--------|
| `licitacheck` | gru | 2 shared | 2GB | https://app.licitacheck.com.br | 🟢 |
| `licitacheck-ai-lab` | gru | 1 shared | 1GB | https://licitacheck-ai-lab.fly.dev | 🟢 |
| `licitacheck-landing` | gru | 1 shared | 512MB | https://www.licitacheck.com.br | 🟢 |

**Database:** Neon PostgreSQL (sa-east-1)

---

## 🔧 Principais Comandos

### Status & Logs
```bash
flyctl status --app licitacheck
flyctl logs --app licitacheck --tail 50 -f          # streaming
flyctl logs --app licitacheck --tail 100 | grep error
```

### SSH Console (debugging)
```bash
flyctl ssh console --app licitacheck

# Inside:
npx prisma db push --skip-generate
npx prisma migrate status
psql $DATABASE_URL -c "SELECT 1"
exit
```

### Deploy
```bash
flyctl deploy --app licitacheck --remote-only --wait-timeout 300
```

### Secrets
```bash
flyctl secrets set KEY=value --app licitacheck
flyctl secrets list --app licitacheck
flyctl secrets unset KEY --app licitacheck
```

### Restart
```bash
flyctl machines restart <machine-id> --app licitacheck
```

### Rollback (se quebrou)
```bash
flyctl releases --app licitacheck
flyctl releases rollback --app licitacheck
```

---

## ✅ Checklist Mínimo Pré-Deploy

- [ ] `git status` limpo
- [ ] `npm run typecheck` OK
- [ ] `flyctl secrets list --app licitacheck` mostra DATABASE_URL
- [ ] Banco de dados respondendo
- [ ] Nenhum erro nos logs recentes

---

## 🚨 Troubleshooting Rápido

| Problema | Solução |
|----------|---------|
| Machine não sobe | `flyctl logs --tail 100` \| ver "ERROR" |
| Database connection refused | `flyctl secrets list` \| verificar DATABASE_URL |
| HTTP 502 Bad Gateway | `flyctl status` \| verificar se "Healthy" |
| Deployment timeout | Ver logs; `npm run prisma:push` via SSH console |
| SSL certificate "Not verified" | Aguardar DNS propagar (5-15 min); `flyctl certs check` |

---

## 🔐 Variáveis Críticas

```
DATABASE_URL           → PostgreSQL Neon
APP_BASE_URL           → https://app.licitacheck.com.br
NEXTAUTH_SECRET        → 🚫 NÃO MUDAR EM PRODUÇÃO (tudo expira)
NEXTAUTH_URL           → https://app.licitacheck.com.br
AI_LAB_BASE_URL        → https://licitacheck-ai-lab.fly.dev
AI_LAB_API_KEY         → Token privado
OPENAI_API_KEY         → Para embeddings
DEEPSEEK_API_KEY       → Modelo IA primário
NODE_ENV               → production
```

---

## 🔗 Links Importantes

| Recurso | URL |
|---------|-----|
| Fly.io Dashboard | https://fly.io/apps |
| Neon Console | https://console.neon.tech |
| Cloudflare DNS | https://dash.cloudflare.com |
| App URL | https://app.licitacheck.com.br |
| Health Check | https://app.licitacheck.com.br/api/health |
| AI Lab API | https://licitacheck-ai-lab.fly.dev/api/v1/keys |

---

## 📂 Arquivos de Referência

```
DEPLOYMENT_FLY_IO.md       ← Guia completo (passo a passo)
DEPLOYMENT_SCRIPTS.md      ← Scripts prontos + checklists
DEPLOYMENT_QUICK_REF.md    ← Este arquivo (respostas rápidas)
fly.toml                   ← Config app LicitaCheck
fly-landing.toml           ← Config landing page
licitacoes-ai-lab/fly.toml ← Config AI Lab
scripts/cloud-run-start.mjs ← Startup script
CLAUDE.md                  ← Docs do projeto
```

---

## 🎬 Cenários Comuns

### Cenário 1: Deploy simples (LicitaCheck main)
```bash
cd /Users/cristianoneto/Documents/projetos/Licitacheck
git pull origin main
npm run typecheck
./scripts/deploy-fly-production.sh licitacheck
flyctl status --app licitacheck
curl https://app.licitacheck.com.br/api/health | jq
```

### Cenário 2: Deploy AI Lab com DB sync
```bash
cd licitacoes-ai-lab
git pull origin main
flyctl deploy --app licitacheck-ai-lab --remote-only
flyctl ssh console --app licitacheck-ai-lab
# Inside: npx prisma db push --skip-generate
exit
curl https://licitacheck-ai-lab.fly.dev/api/v1/keys | jq
```

### Cenário 3: Rollback urgente
```bash
flyctl releases --app licitacheck              # ver releases
flyctl releases rollback --app licitacheck     # volta para anterior
flyctl status --app licitacheck                # verificar
curl https://app.licitacheck.com.br/api/health | jq
```

### Cenário 4: Debug de erro no app
```bash
flyctl logs --app licitacheck --tail 100 | grep -i error
flyctl ssh console --app licitacheck
# Inside: npx prisma db execute --stdin < echo "SELECT 1"
exit
```

---

## ⚠️ Cuidados Críticos

🚫 **NUNCA:**
- Mudar NEXTAUTH_SECRET em produção (todos sessions expiram)
- Fazer commit de `.env`
- Deletar DATABASE_URL sem backup
- Deploy sem `npm run typecheck`

✅ **SEMPRE:**
- Fazer `git pull origin main` antes de deploy
- Verificar `flyctl status` após deploy
- Monitorar logs por 5 minutos pós-deploy
- Ter plano de rollback

---

## 📊 Status Atual (2026-06-29)

```
✅ Todos os apps deployados no Fly.io
✅ Database sincronizado (17 migrations)
✅ Health checks respondendo
✅ SSL certificates criados
⏳ DNS propagação global (aguardando)
⏳ SSL validation final (deve terminar em 5-15 min)
```

---

## 🤔 FAQ Rápido

**P: Como fazer deploy?**  
R: `./scripts/deploy-fly-production.sh licitacheck`

**P: Como verificar se está online?**  
R: `curl https://app.licitacheck.com.br/api/health | jq`

**P: Como ver logs?**  
R: `flyctl logs --app licitacheck --tail 50 -f`

**P: Como fazer rollback?**  
R: `flyctl releases rollback --app licitacheck`

**P: Como atualizar secrets?**  
R: `flyctl secrets set KEY=value --app licitacheck`

**P: Como debugar erro?**  
R: `flyctl ssh console --app licitacheck`

---

## 📞 Contato

**Agent que fez setup:** GitHub Copilot  
**Data de criação:** 2026-06-29  
**Próxima revisão:** Após SSL validation

---

**Leia também:**
1. `DEPLOYMENT_FLY_IO.md` — Guia completo
2. `DEPLOYMENT_SCRIPTS.md` — Scripts e checklists
3. `CLAUDE.md` — Docs do projeto
