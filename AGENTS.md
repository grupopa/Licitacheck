# AGENTS.md — Regras para Agentes de IA neste repositório

Este arquivo define regras obrigatórias para qualquer agente de IA (Claude, opencode, Copilot, etc.) que trabalhar neste repositório.

---

## ⚠️ CRÍTICO: Módulo Sniper Comprasnet (NÃO TOCAR SEM PERMISSÃO)

O módulo **Sniper Comprasnet** é uma extensão de navegador integrada ao LicitaCheck. Ele é
produzido e mantido em paralelo, e o backend dele vive **neste repositório**. Não é um módulo
legado nem descartável — é um produto ativo e pago.

### Arquivos e pastas do Sniper — NÃO MODIFICAR, NÃO DELETAR, NÃO REVERTER

| Caminho | Descrição |
|---|---|
| `app/api/v1/sniper/` | Rotas POST do sniper: `presets`, `report`, `heartbeat` |
| `app/api/api-keys/route.ts` | Criação/lista/revogação de API keys (licenças da extensão) |
| `app/api/user/integrations/route.ts` | Integrações do usuário |
| `app/api/v1/opportunities/route.ts` | Rotas de oportunidades (usa `validateApiKey`) |
| `app/ferramentas/lances/page.tsx` | Página de gerenciamento de licenças da extensão |
| `app/privacidade-extensao/page.tsx` | Política de privacidade da extensão (exigida pela Chrome Web Store) |
| `components/sniper/sniper-license-manager.tsx` | UI de gerenciamento de chaves |
| `server/services/api-keys.ts` | Serviço de API keys (ARQUIVO — não confundir com a pasta) |
| `server/services/sniper/sniper-sync-service.ts` | Preset/report/heartbeat do sniper |
| `lib/tool-suite-access.ts` | Catálogo de features (contém `BID_AUTOMATION`) |
| `proxy.ts` | Middleware — contém regras CORS para `/api/v1/sniper/` |
| `app/sitemap.ts` | Sitemap (inclui `/ferramentas/lances`) |

### Regras absolutas

1. **NUNCA** deletar, mover, renomear ou reverter os arquivos acima.
2. **NUNCA** recriar a pasta `server/services/api-keys/` (o stub antigo). O correto é o
   **arquivo único** `server/services/api-keys.ts`. Se a pasta aparecer, remova-a.
3. **NUNCA** remover as regras de CORS de `/api/v1/sniper/` do `proxy.ts` — a extensão roda
   como content script na origem do Comprasnet e depende delas.
4. **NUNCA** fazer `git reset --hard` / `git checkout` que remova esses arquivos do working tree.
5. Ao fazer `git pull`/`git rebase`, confirme que essas pastas continuam presentes. Se sumirem,
   restaure com `git checkout HEAD -- <caminho>`.
6. A extensão está publicada na Chrome Web Store. A página `/privacidade-extensao` **deve estar
   sempre no ar** (HTTP 200) — um 404 gera rejeição na revisão.

---

## Deploy

- O deploy é via GitHub Actions (`.github/workflows/deploy.yml`) + `scripts/deploy.sh` na VPS.
- O workflow **não roda** o deploy se Typecheck, Lint ou Build falharem — isso é intencional.
- Nunca force um deploy com código que não passa no CI.
- O health check após o deploy é paciente (até 8 tentativas ~60s) — não encurte.

---

## Convenções gerais

- Antes de criar algo novo, verifique se já não existe no projeto (regra principal do CLAUDE.md).
- Não duplique módulos, engines, serviços ou componentes.
- Ao modificar código, rode `npx tsc --noEmit` e `npx eslint app components lib` antes de commitar.
- Não deixe `console.log` de debug em arquivos de produção.
